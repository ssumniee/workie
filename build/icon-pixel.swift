// 자체 도안 픽셀 외계인 앱 아이콘 생성 (저작권 문제 없는 기본 아이콘)
// 실행: swift build/icon-pixel.swift  → build/icon.png (1024x1024)
import AppKit

let size: CGFloat = 1024
let img = NSImage(size: NSSize(width: size, height: size))
img.lockFocus()

// 배경: 어두운 보라 그라디언트 라운드 사각형 (macOS 아이콘 마진 관례 ~10%)
let inset: CGFloat = 100
let bg = NSRect(x: inset, y: inset, width: size - inset * 2, height: size - inset * 2)
let path = NSBezierPath(roundedRect: bg, xRadius: 185, yRadius: 185)
NSGradient(
  starting: NSColor(calibratedRed: 0.21, green: 0.18, blue: 0.32, alpha: 1),
  ending: NSColor(calibratedRed: 0.09, green: 0.08, blue: 0.15, alpha: 1)
)!.draw(in: path, angle: -90)

// 픽셀 외계인 — 자체 도안 (테마색 #9b8cff)
let rows = [
  "..X.....X..",
  "...X...X...",
  "..XXXXXXX..",
  ".XXXXXXXXX.",
  "XXX.XXX.XXX",
  "XXXXXXXXXXX",
  "X.X.....X.X",
  "..XX...XX..",
]
let cell: CGFloat = 54
let cols = CGFloat(rows[0].count)
let gridW = cols * cell
let gridH = CGFloat(rows.count) * cell
let originX = (size - gridW) / 2
let topY = (size + gridH) / 2 // AppKit 좌표는 아래가 원점 — 위에서부터 그림

NSColor(calibratedRed: 0.61, green: 0.55, blue: 1.0, alpha: 1).setFill()
for (r, row) in rows.enumerated() {
  for (c, ch) in row.enumerated() where ch == "X" {
    NSRect(
      x: originX + CGFloat(c) * cell,
      y: topY - CGFloat(r + 1) * cell,
      width: cell, height: cell
    ).fill()
  }
}

img.unlockFocus()

let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
let png = rep.representation(using: .png, properties: [:])!
try! png.write(to: URL(fileURLWithPath: "build/icon.png"))
print("build/icon.png 생성 완료")
