// Lightweight React Native interfaces for executing the actual installed C++
// owner, including layout calls for which Yoga skips measureContent.
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

namespace facebook::react {
using Float = float;
struct Size { float width = 0; float height = 0; };
struct LayoutContext { float fontSizeMultiplier = 1; float pointScaleFactor = 1; };
struct LayoutConstraints {};
struct TextLayoutContext { float pointScaleFactor = 1; };
enum class RNUITextViewEllipsizeMode { Head, Middle, Tail, Clip };
enum class EllipsizeMode { Head, Middle, Tail, Clip };
enum class RNUITextViewChildFontStyle { Italic, Normal };
enum class FontStyle { Italic, Normal };
enum class RNUITextViewChildFontWeight { Bold, UltraLight, Light, Medium, Semibold, Heavy, Normal };
enum class FontWeight { Bold, UltraLight, Light, Medium, Semibold, Heavy, Regular };
enum class RNUITextViewChildTextDecorationLine { LineThrough, Underline, None };
enum class TextDecorationLineType { Strikethrough, Underline, None };
enum class RNUITextViewChildTextDecorationStyle { Solid, Dotted, Dashed, Double };
enum class TextDecorationStyle { Solid, Dotted, Dashed, Double };
enum class RNUITextViewChildTextAlign { Left, Right, Center, Justify, Auto };
enum class TextAlignment { Left, Right, Center, Justified, Natural };
struct TextAttributes {
  bool allowFontScaling = true;
  float fontSize = 16, lineHeight = 22, textShadowRadius = 0, letterSpacing = 0;
  int backgroundColor = 0, foregroundColor = 0, textShadowColor = 0;
  int textShadowOffset = 0, textDecorationColor = 0;
  std::string fontFamily;
  FontStyle fontStyle = FontStyle::Normal;
  FontWeight fontWeight = FontWeight::Regular;
  TextDecorationLineType textDecorationLineType = TextDecorationLineType::None;
  TextDecorationStyle textDecorationStyle = TextDecorationStyle::Solid;
  TextAlignment alignment = TextAlignment::Natural;
  static TextAttributes defaultTextAttributes() { return {}; }
};
struct AttributedString {
  struct Fragment { std::string string; TextAttributes textAttributes; };
  std::vector<Fragment> fragments;
  void appendFragment(Fragment fragment) { fragments.push_back(std::move(fragment)); }
  std::string text() const {
    std::string result;
    for (const auto& fragment : fragments) result += fragment.string;
    return result;
  }
};
struct AttributedStringBox { AttributedString value; };
struct ParagraphAttributes {
  int maximumNumberOfLines = 0;
  EllipsizeMode ellipsizeMode = EllipsizeMode::Tail;
};
struct TextLayoutManager {
  explicit TextLayoutManager(int) {}
  struct Measurement { Size size; };
  Measurement measure(const AttributedStringBox&, const ParagraphAttributes&,
                      const TextLayoutContext&, const LayoutConstraints&) const { return {}; }
};
struct RNUITextViewProps {
  int numberOfLines = 0, backgroundColor = 0;
  bool allowFontScaling = true;
  RNUITextViewEllipsizeMode ellipsizeMode = RNUITextViewEllipsizeMode::Tail;
};
struct RNUITextViewEventEmitter {};
struct RNUITextViewChildProps {
  std::string text, fontFamily;
  float fontSize = 16, lineHeight = 22, shadowRadius = 0, letterSpacing = 0;
  int backgroundColor = 0, color = 1, shadowColor = 0, shadowOffset = 0, textDecorationColor = 0;
  RNUITextViewChildFontStyle fontStyle = RNUITextViewChildFontStyle::Normal;
  RNUITextViewChildFontWeight fontWeight = RNUITextViewChildFontWeight::Normal;
  RNUITextViewChildTextDecorationLine textDecorationLine = RNUITextViewChildTextDecorationLine::None;
  RNUITextViewChildTextDecorationStyle textDecorationStyle = RNUITextViewChildTextDecorationStyle::Solid;
  RNUITextViewChildTextAlign textAlign = RNUITextViewChildTextAlign::Auto;
};
struct ShadowNode {
  virtual ~ShadowNode() = default;
  std::vector<std::shared_ptr<ShadowNode>> children;
};
struct ShadowNodeFragment {};
struct ShadowNodeTraits {
  enum class Trait { LeafYogaNode, MeasurableYogaNode };
  void set(Trait) {}
};
inline constexpr char RNUITextViewComponentName[] = "RNUITextView";
template<const char*, class Props, class Emitter, class State>
struct ConcreteViewShadowNode : ShadowNode {
  Props props;
  State state;
  ConcreteViewShadowNode() = default;
  ConcreteViewShadowNode(const ShadowNode& source, const ShadowNodeFragment&) {
    const auto& previous = dynamic_cast<const ConcreteViewShadowNode&>(source);
    children = previous.children; props = previous.props; state = previous.state;
  }
  static ShadowNodeTraits BaseTraits() { return {}; }
  const Props& getConcreteProps() const { return props; }
  const auto& getChildren() const { return children; }
  int getContextContainer() const { return 0; }
  void ensureUnsealed() {}
  void setStateData(State value) { state = std::move(value); }
  virtual Size measureContent(const LayoutContext&, const LayoutConstraints&) const { return {}; }
  virtual void layout(LayoutContext) {}
};
struct RNUITextViewChildShadowNode : ShadowNode {
  RNUITextViewChildProps props;
  const auto& getConcreteProps() const { return props; }
};
}

// INSERT_NATIVE_HEADER
// INSERT_NATIVE_SOURCE

using namespace facebook::react;
void check(bool condition, const char* message) {
  if (!condition) throw std::runtime_error(message);
}
auto span(std::string text) {
  auto child = std::make_shared<RNUITextViewChildShadowNode>();
  child->props.text = std::move(text);
  return child;
}
int main(int argc, char** argv) {
  try {
    check(argc == 2, "missing scenario");
    const std::string scenario = argv[1];
    RNUITextViewShadowNode paragraph;
    auto first = span("I'll verify ");
    auto second = span("the complete response.");
    paragraph.children = {first, second};
    LayoutContext context;
    if (scenario == "initial") {
      paragraph.layout(context);
    } else if (scenario == "clone") {
      paragraph.measureContent(context, {});
      paragraph.layout(context);
      RNUITextViewShadowNode clone(paragraph, {});
      clone.layout(context);
      check(clone.state.attributedString.text() == "I'll verify the complete response.", "clone lost text on a size cache hit");
      return 0;
    } else if (scenario == "growth") {
      paragraph.measureContent(context, {});
      second = span("the complete response, including the streamed continuation.");
      paragraph.children[1] = second;
      paragraph.layout(context);
      check(paragraph.state.attributedString.text() == "I'll verify the complete response, including the streamed continuation.", "streamed growth did not reach render state");
      return 0;
    } else if (scenario == "isolation") {
      paragraph.measureContent(context, {});
      RNUITextViewShadowNode other;
      other.children = {span("a different conversation")};
      other.measureContent(context, {});
      paragraph.layout(context);
    } else if (scenario == "styles") {
      second->props.fontStyle = RNUITextViewChildFontStyle::Italic;
      second->props.fontWeight = RNUITextViewChildFontWeight::Semibold;
      second->props.color = 42;
      second->props.fontFamily = "monospace";
      second->props.text = "the Unicode response: caf\xc3\xa9 \xf0\x9f\x8e\xb5\nnext line";
      context.fontSizeMultiplier = 1.5;
      paragraph.layout(context);
      const auto& result = paragraph.state.attributedString.fragments;
      check(result.size() == 2, "formatted spans disappeared");
      check(result[1].string == second->props.text, "Unicode or line breaks changed");
      check(result[1].textAttributes.foregroundColor == 42, "link color lost");
      check(result[1].textAttributes.fontFamily == "monospace", "inline code font lost");
      check(result[1].textAttributes.fontWeight == FontWeight::Semibold, "emphasis lost");
      check(result[1].textAttributes.fontStyle == FontStyle::Italic, "italic lost");
      check(result[1].textAttributes.fontSize == 24 && result[1].textAttributes.lineHeight == 33, "font scaling lost");
      paragraph.props.allowFontScaling = false;
      paragraph.layout(context);
      check(paragraph.state.attributedString.fragments[1].textAttributes.fontSize == 16, "disabled font scaling changed");
      return 0;
    } else if (scenario == "clear") {
      paragraph.measureContent(context, {});
      paragraph.children.clear();
      paragraph.layout(context);
      check(paragraph.state.attributedString.text().empty(), "removed text remained in render state");
      return 0;
    } else {
      throw std::runtime_error("unknown scenario");
    }
    check(paragraph.state.attributedString.text() == "I'll verify the complete response.", "current paragraph content was not published");
    return 0;
  } catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
  }
}
