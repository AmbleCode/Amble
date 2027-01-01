package org.amble.wear

// Splits a reply into the few block kinds a wrist can show: paragraphs, headings, list items and
// code. Anything else stays readable as a paragraph.
//
// Adapted, by way of watchos/WatchMarkdown.swift, from WatchMarkdown.swift in paseo-watch
// (https://github.com/DeppWang/paseo-watch), MIT License, Copyright (c) 2026 DeppWang.
// Permission is hereby granted, free of charge, to any person obtaining a copy of that software
// and associated documentation files, to deal in the Software without restriction, subject to the
// following conditions: the above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT
// WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
// ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE
// OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

sealed interface Block {
  data class Paragraph(val text: String) : Block
  data class Heading(val text: String, val level: Int) : Block
  data class Item(val text: String, val marker: String) : Block
  data class Code(val text: String) : Block
}

fun markdownBlocks(source: String): List<Block> {
  val result = ArrayList<Block>()
  val paragraph = ArrayList<String>()
  val code = ArrayList<String>()
  var fence = 0
  fun flush() {
    if (paragraph.isNotEmpty()) {
      result.add(Block.Paragraph(paragraph.joinToString("\n")))
      paragraph.clear()
    }
  }
  for (line in source.split("\n")) {
    val trimmed = line.trim()
    val ticks = trimmed.takeWhile { it == '`' }.length
    if (fence > 0) {
      if (ticks >= fence && trimmed.drop(ticks).isEmpty()) {
        result.add(Block.Code(code.joinToString("\n")))
        code.clear()
        fence = 0
      } else code.add(line)
      continue
    }
    if (ticks >= 3 && '`' !in trimmed.drop(ticks)) {
      flush()
      fence = ticks
    } else if (trimmed.isEmpty()) {
      flush()
    } else {
      val space = trimmed.indexOf(' ')
      val marker = if (space < 0) "" else trimmed.substring(0, space)
      val text = if (space < 0) "" else trimmed.substring(space + 1)
      when {
        marker.length in 1..6 && marker.all { it == '#' } -> {
          flush()
          result.add(Block.Heading(text, marker.length))
        }
        marker == "-" || marker == "*" || marker == "+" -> {
          flush()
          result.add(Block.Item(text, "•"))
        }
        marker.length > 1 && marker.endsWith(".") && marker.dropLast(1).all { it.isDigit() } -> {
          flush()
          result.add(Block.Item(text, marker))
        }
        else -> paragraph.add(line)
      }
    }
  }
  // A fence the reply never closed is still code.
  if (fence > 0) result.add(Block.Code(code.joinToString("\n")))
  flush()
  return result
}

/** The blocks of the first `characters` of a reply, for the collapsed card. */
fun markdownPreview(source: String, characters: Int): List<Block> =
  if (source.length <= characters) markdownBlocks(source)
  else markdownBlocks(source.take(characters).trim() + "…")

data class Span(val text: String, val bold: Boolean = false, val italic: Boolean = false, val code: Boolean = false, val link: Boolean = false)

private val INLINE = Regex(
  """\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|\[([^\]]+)\]\([^)\s]*\)|(?<![\w*])\*([^\s*][^*]*?)\*(?![\w*])|(?<![\w_])_([^\s_][^_]*?)_(?![\w_])""",
)

/** Bold, italics, code and links. Links are styled and never opened from the wrist. */
fun inlineSpans(text: String): List<Span> {
  val spans = ArrayList<Span>()
  var at = 0
  for (match in INLINE.findAll(text)) {
    if (match.range.first > at) spans.add(Span(text.substring(at, match.range.first)))
    val g = match.groupValues
    spans.add(
      when {
        g[1].isNotEmpty() || g[2].isNotEmpty() -> Span(g[1] + g[2], bold = true)
        g[3].isNotEmpty() -> Span(g[3], code = true)
        g[4].isNotEmpty() -> Span(g[4], link = true)
        else -> Span(g[5] + g[6], italic = true)
      },
    )
    at = match.range.last + 1
  }
  if (at < text.length) spans.add(Span(text.substring(at)))
  return spans
}
