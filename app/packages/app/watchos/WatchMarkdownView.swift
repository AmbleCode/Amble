import SwiftUI

/// A Bot's reply with its formatting. Links are shown styled but never opened from the wrist.
struct WatchMarkdownText: View {
  let blocks: [WatchMarkdown.Block]

  var body: some View {
    VStack(alignment: .leading, spacing: 5) {
      ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
        switch block {
        case .paragraph(let line):
          inline(line)
        case .heading(let line, let level):
          inline(line).font(level <= 2 ? .headline : .footnote).bold()
        case .listItem(let line, let marker):
          HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(verbatim: marker).foregroundStyle(.secondary)
            inline(line)
          }
        case .code(let line):
          Text(verbatim: line)
            .font(.system(.caption2, design: .monospaced))
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(6)
            .background(.black.opacity(0.5), in: RoundedRectangle(cornerRadius: 6))
        }
      }
    }
    .font(.footnote)
    .environment(\.openURL, OpenURLAction { _ in .discarded })
  }

  private func inline(_ line: String) -> Text {
    if let rendered = WatchMarkdown.inline(line) { return Text(rendered) }
    return Text(verbatim: line)
  }
}
