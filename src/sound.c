// A small mixer over the macOS default audio output. Blood makes the samples and loads them once;
// the game thread then queues plays, and the audio thread mixes them without locks or allocation.
#include <AudioToolbox/AudioToolbox.h>
#include <math.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

enum { CUES = 17, VOICES = 24, QUEUE = 64 };

typedef struct { float *at; size_t len; } Clip;
typedef struct { uint32_t cue; float gain, rate; } Play;
typedef struct { const Clip *clip; double pos; float gain, rate; } Voice;

static Clip clips[CUES];
static Play queue[QUEUE];
static _Atomic uint32_t head, tail;
static _Atomic float master = 1.0f, loop_target;
static Voice voices[VOICES];
static float master_now = 1.0f, loop_now;
static size_t loop_pos;
static AudioUnit unit;

// Clips must be loaded before the device opens: the audio thread reads them freely afterwards.
int64_t ast_sound_load(uint64_t cue, const float *at, size_t len) {
    if (cue >= CUES || len == 0 || unit) return -1;
    float *copy = malloc(len * sizeof *copy);
    if (!copy) return -1;
    memcpy(copy, at, len * sizeof *copy);
    free(clips[cue].at);
    clips[cue] = (Clip){copy, len};
    return 0;
}

// Queues one play. A full queue drops it, which beats making the game wait.
void ast_sound_play(uint64_t cue, float gain, float rate) {
    if (cue >= CUES || !(rate > 0.0f)) return;
    uint32_t t = atomic_load_explicit(&tail, memory_order_relaxed);
    if (t - atomic_load_explicit(&head, memory_order_acquire) >= QUEUE) return;
    queue[t % QUEUE] = (Play){(uint32_t)cue, gain, rate};
    atomic_store_explicit(&tail, t + 1, memory_order_release);
}

// Clip 0 loops for ever at this volume, gliding to it so it never clicks.
void ast_sound_loop(float gain) { atomic_store(&loop_target, gain); }
void ast_sound_master(float gain) { atomic_store(&master, gain); }

static void start_queued(void) {
    uint32_t h = atomic_load_explicit(&head, memory_order_relaxed);
    uint32_t t = atomic_load_explicit(&tail, memory_order_acquire);
    for (; h != t; h++) {
        Play p = queue[h % QUEUE];
        if (!clips[p.cue].len) continue;
        // Use a free voice, or replace the one closest to its end.
        Voice *best = &voices[0];
        double least = INFINITY;
        for (int i = 0; i < VOICES; i++) {
            double left = voices[i].clip ? (double)voices[i].clip->len - voices[i].pos : -1.0;
            if (left < least) { least = left; best = &voices[i]; }
        }
        *best = (Voice){&clips[p.cue], 0.0, p.gain, p.rate};
    }
    atomic_store_explicit(&head, h, memory_order_release);
}

void ast_sound_mix(float *out, size_t frames) {
    start_queued();
    float want_master = atomic_load(&master), want_loop = atomic_load(&loop_target);
    for (size_t f = 0; f < frames; f++) {
        master_now += (want_master - master_now) * 0.002f;
        loop_now += (want_loop - loop_now) * 0.0012f;
        float sum = 0.0f;
        if (clips[0].len) {
            sum += clips[0].at[loop_pos] * loop_now;
            if (++loop_pos >= clips[0].len) loop_pos = 0;
        }
        for (int i = 0; i < VOICES; i++) {
            Voice *v = &voices[i];
            if (!v->clip) continue;
            size_t k = (size_t)v->pos;
            if (k + 1 >= v->clip->len) { v->clip = NULL; continue; }
            float mix = (float)(v->pos - (double)k);
            sum += (v->clip->at[k] * (1.0f - mix) + v->clip->at[k + 1] * mix) * v->gain;
            v->pos += v->rate;
        }
        out[f] = tanhf(sum * master_now);
    }
}

static OSStatus render(void *ctx, AudioUnitRenderActionFlags *flags, const AudioTimeStamp *when,
                       UInt32 bus, UInt32 frames, AudioBufferList *io) {
    (void)ctx; (void)flags; (void)when; (void)bus;
    ast_sound_mix(io->mBuffers[0].mData, frames);
    return noErr;
}

// Starts playing through the default output. Returns 0, or -1 when there is no usable device.
int64_t ast_sound_open(double sample_rate) {
    if (unit) return 0;
    AudioComponentDescription d = {kAudioUnitType_Output, kAudioUnitSubType_DefaultOutput,
                                   kAudioUnitManufacturer_Apple, 0, 0};
    AudioComponent c = AudioComponentFindNext(NULL, &d);
    AudioUnit u = NULL;
    if (!c || AudioComponentInstanceNew(c, &u) != noErr) return -1;
    AudioStreamBasicDescription mono = {
        .mSampleRate = sample_rate, .mFormatID = kAudioFormatLinearPCM,
        .mFormatFlags = kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked,
        .mBytesPerPacket = 4, .mFramesPerPacket = 1, .mBytesPerFrame = 4,
        .mChannelsPerFrame = 1, .mBitsPerChannel = 32};
    AURenderCallbackStruct cb = {render, NULL};
    if (AudioUnitSetProperty(u, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &mono, sizeof mono) != noErr ||
        AudioUnitSetProperty(u, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &cb, sizeof cb) != noErr ||
        AudioUnitInitialize(u) != noErr) {
        AudioComponentInstanceDispose(u);
        return -1;
    }
    unit = u;
    if (AudioOutputUnitStart(u) != noErr) {
        AudioUnitUninitialize(u);
        AudioComponentInstanceDispose(u);
        unit = NULL;
        return -1;
    }
    return 0;
}

void ast_sound_close(void) {
    if (!unit) return;
    AudioOutputUnitStop(unit);
    AudioUnitUninitialize(unit);
    AudioComponentInstanceDispose(unit);
    unit = NULL;
}
