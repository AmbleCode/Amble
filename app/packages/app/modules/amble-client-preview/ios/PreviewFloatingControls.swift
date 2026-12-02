import UIKit

/// Position is a fraction of the available safe rectangle, retained by this viewer only.
final class PreviewFloatingControls: NSObject {
  private weak var button: UIButton?
  private weak var container: UIView?
  private let availableBounds: () -> CGRect
  private let interaction: () -> Void
  private let hold = UILongPressGestureRecognizer()
  private var position = CGPoint(x: 1, y: 0)
  private var touchOffset: CGPoint?
  private var lastBounds = CGRect.zero

  init(button: UIButton, container: UIView, interaction: @escaping () -> Void, availableBounds: @escaping () -> CGRect) {
    self.button = button; self.container = container; self.availableBounds = availableBounds
    self.interaction = interaction
    super.init()
    hold.minimumPressDuration = 0.35
    hold.allowableMovement = 10
    hold.numberOfTouchesRequired = 1
    hold.cancelsTouchesInView = true
    hold.addTarget(self, action: #selector(move(_:)))
    button.addGestureRecognizer(hold)
    button.accessibilityHint = "Touch and hold, then drag to move"
  }

  private func bounds() -> CGRect {
    guard let button else { return .zero }
    let safe = availableBounds()
    return CGRect(x: safe.minX + 12, y: safe.minY + 8,
      width: max(0, safe.width - 24 - button.bounds.width),
      height: max(0, safe.height - 16 - button.bounds.height))
  }

  func layout() {
    guard let button, button.bounds.width > 0 else { return }
    let bounds = bounds()
    if bounds != lastBounds { cancel(); lastBounds = bounds }
    // Auto Layout owns the original top/trailing anchors; motion only translates the button.
    let base = button.frame.origin.applying(button.transform.inverted())
    button.transform = CGAffineTransform(translationX: bounds.minX + position.x * bounds.width - base.x,
      y: bounds.minY + position.y * bounds.height - base.y)
  }

  @objc private func move(_ gesture: UILongPressGestureRecognizer) {
    guard let button, let container, button.window != nil, !button.isHidden else { cancel(); return }
    // The required touch count configures recognition, not an active drag's limit.
    // Retire a multi-touch update before it can move the control or signal activity.
    if gesture.state == .began || gesture.state == .changed {
      guard gesture.numberOfTouches == 1 else { cancel(); return }
    }
    let touch = gesture.location(in: container)
    if gesture.state == .began {
      touchOffset = CGPoint(x: touch.x - button.frame.minX, y: touch.y - button.frame.minY)
      button.isHighlighted = false
      UIImpactFeedbackGenerator(style: .light).impactOccurred()
      interaction()
    }
    if gesture.state == .changed || gesture.state == .ended, let offset = touchOffset {
      let bounds = bounds()
      let x = max(bounds.minX, min(bounds.maxX, touch.x - offset.x))
      let y = max(bounds.minY, min(bounds.maxY, touch.y - offset.y))
      if bounds.width > 0 { position.x = (x - bounds.minX) / bounds.width }
      if bounds.height > 0 { position.y = (y - bounds.minY) / bounds.height }
      layout()
    }
    if gesture.state == .ended || gesture.state == .cancelled || gesture.state == .failed { touchOffset = nil }
  }

  func cancel() {
    touchOffset = nil
    if hold.state == .began || hold.state == .changed || hold.state == .possible {
      hold.isEnabled = false; hold.isEnabled = true
    }
  }
}
