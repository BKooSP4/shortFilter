// Draws the shortFilter mark (shield + play) as PNGs. Usage: swift make.swift <outdir>
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

enum Style { case appLight, appDark, appTinted, roundedExt }

func rgb(_ h: UInt32, _ a: CGFloat = 1) -> CGColor {
  CGColor(srgbRed: CGFloat((h >> 16) & 255) / 255, green: CGFloat((h >> 8) & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: a)
}

func shield(_ s: CGFloat) -> CGPath {   // 64-unit design space, y down
  let p = CGMutablePath()
  p.move(to: CGPoint(x: 32 * s, y: 12 * s))
  p.addLine(to: CGPoint(x: 49 * s, y: 18.5 * s))
  p.addLine(to: CGPoint(x: 49 * s, y: 31 * s))
  p.addCurve(to: CGPoint(x: 32 * s, y: 53 * s), control1: CGPoint(x: 49 * s, y: 42 * s), control2: CGPoint(x: 41.8 * s, y: 49.6 * s))
  p.addCurve(to: CGPoint(x: 15 * s, y: 31 * s), control1: CGPoint(x: 22.2 * s, y: 49.6 * s), control2: CGPoint(x: 15 * s, y: 42 * s))
  p.addLine(to: CGPoint(x: 15 * s, y: 18.5 * s))
  p.closeSubpath()
  return p
}
func play(_ s: CGFloat) -> CGPath {
  let p = CGMutablePath()
  p.move(to: CGPoint(x: 27.5 * s, y: 24.5 * s))
  p.addLine(to: CGPoint(x: 40 * s, y: 32 * s))
  p.addLine(to: CGPoint(x: 27.5 * s, y: 39.5 * s))
  p.closeSubpath()
  return p
}

func render(_ size: Int, _ style: Style, _ url: URL) {
  let cs = CGColorSpace(name: CGColorSpace.sRGB)!
  let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  let W = CGFloat(size), s = W / 64
  ctx.translateBy(x: 0, y: W); ctx.scaleBy(x: 1, y: -1)   // y down, like the SVG
  let grad = CGGradient(colorsSpace: cs, colors: [rgb(0xff5a4e), rgb(0xd4145a)] as CFArray, locations: [0, 1])!
  let full = CGRect(x: 0, y: 0, width: W, height: W)

  func fillGradient(_ path: CGPath) {
    ctx.saveGState(); ctx.addPath(path); ctx.clip()
    ctx.drawLinearGradient(grad, start: .zero, end: CGPoint(x: W, y: W), options: [])
    ctx.restoreGState()
  }

  switch style {
  case .appLight, .roundedExt:
    let bg = style == .roundedExt
      ? CGPath(roundedRect: full, cornerWidth: 15 * s, cornerHeight: 15 * s, transform: nil)
      : CGPath(rect: full, transform: nil)       // iOS masks the corners itself
    fillGradient(bg)
    // soft highlight at the top
    ctx.saveGState(); ctx.addPath(bg); ctx.clip()
    let hl = CGGradient(colorsSpace: cs, colors: [rgb(0xffffff, 0.18), rgb(0xffffff, 0)] as CFArray, locations: [0, 1])!
    ctx.drawLinearGradient(hl, start: .zero, end: CGPoint(x: 0, y: W * 0.55), options: [])
    ctx.restoreGState()
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: 1.2 * s), blur: 3 * s, color: rgb(0x7a0030, 0.35))
    ctx.addPath(shield(s)); ctx.setFillColor(rgb(0xffffff)); ctx.fillPath()
    ctx.restoreGState()
    fillGradient(play(s))
  case .appDark:
    ctx.setFillColor(rgb(0x000000)); ctx.fill(full)
    fillGradient(shield(s))
    ctx.addPath(play(s)); ctx.setFillColor(rgb(0xffffff)); ctx.fillPath()
  case .appTinted:
    ctx.setFillColor(rgb(0x000000)); ctx.fill(full)
    ctx.addPath(shield(s)); ctx.setFillColor(rgb(0xffffff)); ctx.fillPath()
    ctx.addPath(play(s)); ctx.setFillColor(rgb(0x000000)); ctx.fillPath()
  }

  let img = ctx.makeImage()!
  var finalImg = img
  if style != .roundedExt {   // App Store icons must have no alpha channel
    let c2 = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                       bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    c2.draw(img, in: full); finalImg = c2.makeImage()!
  }
  let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, finalImg, nil)
  CGImageDestinationFinalize(dest)
}

let out = URL(fileURLWithPath: CommandLine.arguments[1])
try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
render(1024, .appLight, out.appendingPathComponent("AppIcon.png"))
render(1024, .appDark, out.appendingPathComponent("AppIcon-dark.png"))
render(1024, .appTinted, out.appendingPathComponent("AppIcon-tinted.png"))
for n in [48, 64, 96, 128, 256, 512] { render(n, .roundedExt, out.appendingPathComponent("icon-\(n).png")) }
for n in [128, 256, 384] { render(n, .roundedExt, out.appendingPathComponent("large-\(n).png")) }
print("ok")
