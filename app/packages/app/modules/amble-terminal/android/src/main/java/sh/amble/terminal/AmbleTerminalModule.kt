package sh.amble.terminal

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AmbleTerminalModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AmbleTerminal")

    View(AmbleTerminalView::class) {
      Events("onCellMetrics")

      Prop("frame") { view: AmbleTerminalView, frame: TerminalFrameRecord -> view.setFrame(frame) }
      Prop("theme") { view: AmbleTerminalView, theme: TerminalThemeRecord -> view.setTheme(theme) }
      Prop("fontFamily") { view: AmbleTerminalView, family: String -> view.setFontFamily(family) }
      Prop("fontSize") { view: AmbleTerminalView, size: Double -> view.setFontSize(size) }
      Prop("customGlyphs") { view: AmbleTerminalView, glyphs: List<TerminalCustomGlyphRecord> ->
        view.setCustomGlyphs(glyphs)
      }

      OnViewDidUpdateProps { view: AmbleTerminalView -> view.commit() }
    }

    View(AmbleTerminalInputView::class) {
      Events("onTerminalInput", "onTerminalKey", "onFocusChange")

      AsyncFunction("focusInput") { view: AmbleTerminalInputView -> view.focusInput() }
      AsyncFunction("showKeyboard") { view: AmbleTerminalInputView -> view.showKeyboard() }
      AsyncFunction("blurInput") { view: AmbleTerminalInputView -> view.blurInput() }
    }
  }
}
