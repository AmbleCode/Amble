import ExpoModulesCore

public class AmbleTerminalModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AmbleTerminal")

    View(AmbleTerminalView.self) {
      Events("onCellMetrics")

      Prop("frame") { (view: AmbleTerminalView, frame: TerminalFrameRecord) in view.setFrame(frame) }
      Prop("theme") { (view: AmbleTerminalView, theme: TerminalThemeRecord) in view.setTheme(theme) }
      Prop("fontFamily") { (view: AmbleTerminalView, family: String) in view.setFontFamily(family) }
      Prop("fontSize") { (view: AmbleTerminalView, size: Double) in view.setFontSize(size) }
      Prop("customGlyphs") { (view: AmbleTerminalView, glyphs: [TerminalCustomGlyphRecord]) in
        view.setCustomGlyphs(glyphs)
      }

      OnViewDidUpdateProps { (view: AmbleTerminalView) in view.commit() }
    }
  }
}
