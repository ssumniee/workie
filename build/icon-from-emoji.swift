// 👾 이모지를 앱 아이콘(build/icon.png, 1024x1024)으로 렌더
// 사용: swift build/icon-from-emoji.swift
import AppKit

let S: CGFloat = 1024
let emoji = "👾" as NSString

let img = NSImage(size: NSSize(width: S, height: S))
img.lockFocus()

// macOS 아이콘 스타일: 라운드 사각형 배경 (여백 8%)
let m = S * 0.08
let rect = NSRect(x: m, y: m, width: S - m * 2, height: S - m * 2)
let bg = NSBezierPath(roundedRect: rect, xRadius: S * 0.2, yRadius: S * 0.2)
NSColor(calibratedRed: 0.157, green: 0.149, blue: 0.22, alpha: 1).setFill()
bg.fill()

// 이모지 중앙 배치
let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 680)]
let size = emoji.size(withAttributes: attrs)
emoji.draw(at: NSPoint(x: (S - size.width) / 2, y: (S - size.height) / 2 - S * 0.02),
           withAttributes: attrs)

img.unlockFocus()

guard let tiff = img.tiffRepresentation,
      let rep = NSBitmapImageRep(data: tiff),
      let png = rep.representation(using: .png, properties: [:]) else {
  fatalError("PNG 인코딩 실패")
}
let out = URL(fileURLWithPath: "build/icon.png")
try! png.write(to: out)
print("build/icon.png 생성 완료 (1024x1024)")
