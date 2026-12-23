// Draws the app icon as a 1024x1024 PNG: swift tools/icon.swift out.png
import AppKit

let size = 1024
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let c = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
func ink(_ rgb: Int, _ a: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat(rgb >> 16 & 255) / 255, green: CGFloat(rgb >> 8 & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: a)
}
func glow(_ points: [CGPoint], closed: Bool, _ rgb: Int) {
    for (width, alpha) in [(74.0, 0.08), (44.0, 0.18), (17.0, 1.0)] {
        c.setLineWidth(width); c.setStrokeColor(ink(rgb, alpha)); c.setLineJoin(.round); c.setLineCap(.round)
        c.beginPath(); c.addLines(between: points)
        if closed { c.closePath() }
        c.strokePath()
    }
}
let tile = CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824), cornerWidth: 185, cornerHeight: 185, transform: nil)
c.addPath(tile); c.clip()
let sky = CGGradient(colorsSpace: space, colors: [ink(0x1B2250), ink(0x05060F)] as CFArray, locations: [0, 1])!
c.drawLinearGradient(sky, start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
for (x, y, r) in [(210, 520, 6), (300, 250, 5), (560, 190, 6), (800, 420, 5), (470, 800, 5), (840, 230, 7), (250, 790, 6)] {
    c.setFillColor(ink(0xD6DEFF, 0.8)); c.fillEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
}
let radii: [CGFloat] = [1.0, 0.84, 1.06, 0.92, 1.08, 0.8, 1.0, 0.94, 1.1]
glow(radii.enumerated().map { i, r in
    let a = CGFloat(i) / CGFloat(radii.count) * 2 * .pi + 0.3
    return CGPoint(x: 675 + cos(a) * 158 * r, y: 680 + sin(a) * 158 * r)
}, closed: true, 0x9FB4FF)
let at = CGPoint(x: 370, y: 370), aim = CGFloat.pi / 4
glow([(0.0, 170.0), (2.5, 140.0), (.pi, 62.0), (-2.5, 140.0)].map { a, r in
    CGPoint(x: at.x + cos(aim + a) * r, y: at.y + sin(aim + a) * r)
}, closed: true, 0x7CF5E6)
let png = NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])!
try! png.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
