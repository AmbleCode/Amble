import ExpoModulesCore
import UIKit

public class AmblePressFeedbackModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AmblePressFeedback")
    View(AmblePressFeedbackView.self) {
      Prop("tint") { (view: AmblePressFeedbackView, color: UIColor) in view.tint = color }
      Prop("radius") { (view: AmblePressFeedbackView, radius: Double) in view.radius = radius }
      Prop("resetKey") { (view: AmblePressFeedbackView, key: String) in view.reset(key) }
      AsyncFunction("acknowledge") { (view: AmblePressFeedbackView) in view.acknowledge() }
    }
  }
}

final class AmblePressFeedbackView: ExpoView {
  var tint = UIColor.clear
  var radius: Double = 0
  private var acknowledged = false
  private var resetKey = ""
  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isOpaque = false
    isUserInteractionEnabled = false
  }
  func acknowledge() { acknowledged = true; setNeedsDisplay() }
  func reset(_ key: String) {
    if key != resetKey { resetKey = key; acknowledged = false; setNeedsDisplay() }
  }
  override func draw(_ rect: CGRect) {
    if acknowledged { tint.setFill(); UIBezierPath(roundedRect: bounds, cornerRadius: radius).fill() }
  }
}
