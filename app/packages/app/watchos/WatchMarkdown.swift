import Foundation

// Splits a reply into the few block kinds a wrist can show: paragraphs, headings, list items and
// code. Anything else (tables, images, quotes) stays readable as a paragraph.
//
// Adapted from WatchMarkdown.swift in paseo-watch (https://github.com/DeppWang/paseo-watch),
// MIT License, Copyright (c) 2026 DeppWang. Permission is hereby granted, free of charge, to any
// person obtaining a copy of that software and associated documentation files, to deal in the
// Software without restriction, subject to the following conditions: the above copyright notice
// and this permission notice shall be included in all copies or substantial portions of the
// Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
// INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
// PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR
// ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
// ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
enum WatchMarkdown {
  enum Block: Equatable {
    case paragraph(String)
    case heading(String, level: Int)
    case listItem(String, marker: String)
    case code(String)
  }

  static func blocks(_ source: String) -> [Block] {
    var result: [Block] = []
    var paragraph: [String] = []
    var code: [String] = []
    var fenceSize = 0

    func flush() {
      if !paragraph.isEmpty {
        result.append(.paragraph(paragraph.joined(separator: "\n")))
        paragraph.removeAll()
      }
    }

    for raw in source.split(separator: "\n", omittingEmptySubsequences: false) {
      let line = String(raw)
      let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
      let ticks = trimmed.prefix { $0 == "`" }.count
      if fenceSize > 0 {
        if ticks >= fenceSize, trimmed.dropFirst(ticks).isEmpty {
          result.append(.code(code.joined(separator: "\n")))
          code.removeAll()
          fenceSize = 0
        } else {
          code.append(line)
        }
        continue
      }
      if ticks >= 3, !trimmed.dropFirst(ticks).contains("`") {
        flush()
        fenceSize = ticks
      } else if trimmed.isEmpty {
        flush()
      } else if let separator = trimmed.firstIndex(of: " ") {
        let marker = trimmed[..<separator]
        let text = String(trimmed[trimmed.index(after: separator)...])
        if (1...6).contains(marker.count), marker.allSatisfy({ $0 == "#" }) {
          flush()
          result.append(.heading(text, level: marker.count))
        } else if ["-", "*", "+"].contains(marker) {
          flush()
          result.append(.listItem(text, marker: "•"))
        } else if marker.count > 1, marker.last == ".", marker.dropLast().allSatisfy(\.isNumber) {
          flush()
          result.append(.listItem(text, marker: String(marker)))
        } else {
          paragraph.append(line)
        }
      } else {
        paragraph.append(line)
      }
    }
    // A fence the reply never closed is still code.
    if fenceSize > 0 { result.append(.code(code.joined(separator: "\n"))) }
    flush()
    return result
  }

  /// The blocks of the first `characters` of a reply, cut at that point, for the collapsed card.
  static func preview(_ source: String, characters: Int) -> [Block] {
    guard source.count > characters else { return blocks(source) }
    let cut = String(source.prefix(characters))
    return blocks(cut.trimmingCharacters(in: .whitespacesAndNewlines) + "…")
  }

  /// Bold, italics, code and links; falls back to the plain text when it is not valid Markdown.
  static func inline(_ text: String) -> AttributedString? {
    try? AttributedString(
      markdown: text, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))
  }
}
