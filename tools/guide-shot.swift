// Makes the setup-guide pictures from simulator screenshots: crops, blurs
// private things (channel names, thumbnails) and rings what to tap.
//
//   swift tools/guide-shot.swift in.png out.jpg y0 y1 [blur:x0,y0,x1,y1 ...] [ring:x0,y0,x1,y1 ...]
//
// Every number is in simulator tap points (the screenshot is 1206 px wide for
// 721 points), with y counted from the top. The picture is saved 640 px wide.
// For another device set PTS to its width in points, e.g. PTS=907 for the iPad Pro 11".
import AppKit
import CoreImage

let args = CommandLine.arguments
guard args.count >= 5, let src = NSImage(contentsOfFile: args[1]),
      let cg = src.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    print("usage: guide-shot in.png out.jpg y0 y1 [blur:..] [ring:..]"); exit(1)
}
let points = Double(ProcessInfo.processInfo.environment["PTS"] ?? "721")!
let scale = CGFloat(cg.width) / CGFloat(points)
let H = CGFloat(cg.height)
func rect(_ s: Substring) -> CGRect {
    let n = s.split(separator: ",").map { CGFloat(Double($0)!) * scale }
    return CGRect(x: n[0], y: n[1], width: n[2] - n[0], height: n[3] - n[1])
}
let y0 = CGFloat(Double(args[3])!) * scale, y1 = CGFloat(Double(args[4])!) * scale
var blurs: [CGRect] = [], rings: [CGRect] = []
for a in args.dropFirst(5) {
    if a.hasPrefix("blur:") { blurs.append(rect(a.dropFirst(5))) }
    if a.hasPrefix("ring:") { rings.append(rect(a.dropFirst(5))) }
}

// Full-size canvas, top-left origin.
let W = CGFloat(cg.width)
let ctx = CGContext(data: nil, width: cg.width, height: cg.height, bitsPerComponent: 8,
                    bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.draw(cg, in: CGRect(x: 0, y: 0, width: W, height: H))
ctx.translateBy(x: 0, y: H); ctx.scaleBy(x: 1, y: -1)

let ci = CIContext()
let blurred = CIImage(cgImage: cg).clampedToExtent()
    .applyingGaussianBlur(sigma: 22).cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
let blurCG = ci.createCGImage(blurred, from: blurred.extent)!
for r in blurs {
    ctx.saveGState()
    ctx.addPath(CGPath(roundedRect: r, cornerWidth: 18, cornerHeight: 18, transform: nil))
    ctx.clip()
    // draw the blurred copy flipped back to top-left coordinates
    ctx.translateBy(x: 0, y: H); ctx.scaleBy(x: 1, y: -1)
    ctx.draw(blurCG, in: CGRect(x: 0, y: 0, width: W, height: H))
    ctx.restoreGState()
}
for r in rings {
    let rr = r.insetBy(dx: -10, dy: -10)
    ctx.setStrokeColor(CGColor(srgbRed: 0.93, green: 0.16, blue: 0.32, alpha: 1))
    ctx.setLineWidth(9)
    ctx.addPath(CGPath(roundedRect: rr, cornerWidth: min(rr.height / 2, 44),
                       cornerHeight: min(rr.height / 2, 44), transform: nil))
    ctx.strokePath()
}
let full = ctx.makeImage()!
let crop = full.cropping(to: CGRect(x: 0, y: y0, width: W, height: y1 - y0))!

// Scale to 640 px wide and save as JPEG.
let outW = 640, outH = Int((CGFloat(outW) * (y1 - y0) / W).rounded())
let small = CGContext(data: nil, width: outW, height: outH, bitsPerComponent: 8, bytesPerRow: 0,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!,
                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
small.interpolationQuality = .high
small.draw(crop, in: CGRect(x: 0, y: 0, width: outW, height: outH))
let rep = NSBitmapImageRep(cgImage: small.makeImage()!)
let data = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.78])!
try! data.write(to: URL(fileURLWithPath: args[2]))
print("\(args[2]) \(outW)x\(outH) \(data.count / 1024) KB")
