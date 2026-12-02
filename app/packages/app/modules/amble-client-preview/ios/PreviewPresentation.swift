/// Native chrome reserves its own space. System insets belong to the page when
/// expanded, unless the person selects the compatibility layout.
struct PreviewPresentation {
  enum Edge { case screen, safeArea, chrome, dock }
  let top: Edge
  let bottom: Edge
  let fitted: Bool

  init(expanded: Bool, navigationVisible: Bool, workspaceTools: Bool, keepContentInSafeArea: Bool) {
    fitted = !expanded || keepContentInSafeArea
    top = expanded && !navigationVisible ? (fitted ? .safeArea : .screen) : .chrome
    bottom = !expanded && workspaceTools ? .dock : (fitted ? .safeArea : .screen)
  }
}
