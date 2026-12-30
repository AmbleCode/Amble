import XCTest
@testable import AmbleWatchModels

final class WatchMarkdownTests: XCTestCase {
  func testHeadingsListsAndParagraphs() {
    let blocks = WatchMarkdown.blocks("# Title\nSome text\nmore\n\n- one\n* two\n3. three")
    XCTAssertEqual(blocks, [
      .heading("Title", level: 1),
      .paragraph("Some text\nmore"),
      .listItem("one", marker: "•"),
      .listItem("two", marker: "•"),
      .listItem("three", marker: "3."),
    ])
  }

  func testFencedCodeKeepsItsLinesAndAnUnclosedFenceIsStillCode() {
    XCTAssertEqual(WatchMarkdown.blocks("a\n```swift\nlet x = 1\n  # not a heading\n```\nb"), [
      .paragraph("a"), .code("let x = 1\n  # not a heading"), .paragraph("b"),
    ])
    XCTAssertEqual(WatchMarkdown.blocks("```\nrun"), [.code("run")])
  }

  func testAHashWithoutASpaceOrTooManyHashesIsAParagraph() {
    XCTAssertEqual(WatchMarkdown.blocks("#tag"), [.paragraph("#tag")])
    XCTAssertEqual(WatchMarkdown.blocks("####### seven"), [.paragraph("####### seven")])
  }

  func testPreviewCutsAtTheLimitAndShortRepliesAreWhole() {
    XCTAssertEqual(WatchMarkdown.preview("short", characters: 10), [.paragraph("short")])
    XCTAssertEqual(WatchMarkdown.preview("abcdefghij", characters: 4), [.paragraph("abcd…")])
  }

  func testInlineStylesRenderAndPlainTextSurvives() throws {
    let rendered = try XCTUnwrap(WatchMarkdown.inline("a **b** `c`"))
    XCTAssertEqual(String(rendered.characters), "a b c")
  }
}
