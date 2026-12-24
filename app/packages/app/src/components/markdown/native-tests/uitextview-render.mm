// Execute the installed component implementation with real UIKit. Only the
// React Native mount/state/event interfaces are supplied by this fixture.
#import <UIKit/UIKit.h>
#include <cstdio>
#include <cstdlib>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

namespace facebook::react {
struct Props {
  using Shared = std::shared_ptr<const Props>;
  virtual ~Props() = default;
};
enum class RNUITextViewEllipsizeMode { Head, Middle, Tail, Clip };
struct RNUITextViewProps : Props {
  int numberOfLines = 0;
  bool selectable = false;
  bool allowFontScaling = true;
  int backgroundColor = 0;
  RNUITextViewEllipsizeMode ellipsizeMode = RNUITextViewEllipsizeMode::Tail;
};
struct State {
  using Shared = std::shared_ptr<const State>;
  virtual ~State() = default;
};
struct AttributedString { NSAttributedString *native; };
struct FixtureTextState : State {
  using Shared = std::shared_ptr<const FixtureTextState>;
  struct Data { AttributedString attributedString; } data;
  const Data& getData() const { return data; }
};
struct RNUITextViewShadowNode { using ConcreteState = FixtureTextState; };
struct ViewEventEmitter { virtual ~ViewEventEmitter() = default; };
struct RNUITextViewEventEmitter : ViewEventEmitter {
  struct OnTextLayout { int target; std::vector<std::string> lines; };
  struct OnSelectionChange { int target; int start; int end; };
  mutable std::vector<std::string> lines;
  void onTextLayout(OnTextLayout value) const { lines = std::move(value.lines); }
  void onSelectionChange(OnSelectionChange) const {}
};
using ComponentDescriptorProvider = int;
struct RNUITextViewComponentDescriptor {};
template<class T> ComponentDescriptorProvider concreteComponentDescriptorProvider() { return 0; }
}

using namespace facebook::react;
using RNComponentViewUpdateMask = NSUInteger;
NSAttributedString *RCTNSAttributedStringFromAttributedString(const AttributedString& value) {
  return value.native;
}
UIColor *RCTUIColorFromSharedColor(int) { return UIColor.clearColor; }
@protocol RCTRNUITextViewViewProtocol @end
@protocol RCTComponentViewProtocol @end
@interface RCTViewComponentView : UIView <RCTComponentViewProtocol> {
@public
  Props::Shared _props;
  std::shared_ptr<const ViewEventEmitter> _eventEmitter;
}
@property (nonatomic, strong) UIView *contentView;
- (void)finalizeUpdates:(RNComponentViewUpdateMask)mask;
- (void)prepareForRecycle;
- (void)updateProps:(const Props::Shared&)props oldProps:(const Props::Shared&)oldProps;
@end
@implementation RCTViewComponentView
@synthesize contentView = _contentView;
- (void)setContentView:(UIView *)view {
  [_contentView removeFromSuperview];
  _contentView = view;
  [self addSubview:view];
  view.frame = self.bounds;
}
- (void)layoutSubviews { [super layoutSubviews]; self.contentView.frame = self.bounds; }
- (void)finalizeUpdates:(RNComponentViewUpdateMask)mask {}
- (void)prepareForRecycle {}
- (void)updateProps:(const Props::Shared&)props oldProps:(const Props::Shared&)oldProps { _props = props; }
@end
@interface RNUITextViewChild : UIView
@property (nonatomic, copy) NSString *text;
- (void)onPress;
- (void)onLongPress;
@end
@implementation RNUITextViewChild
- (void)onPress {}
- (void)onLongPress {}
@end
@interface RNUITextView : RCTViewComponentView
- (void)updateState:(const State::Shared&)state oldState:(const State::Shared&)oldState;
@end

// INSERT_NATIVE_VIEW

void check(bool condition, const char *message) {
  if (!condition) throw std::runtime_error(message);
}
State::Shared textState(NSString *text) {
  auto state = std::make_shared<FixtureTextState>();
  state->data.attributedString.native = [[NSAttributedString alloc] initWithString:text attributes:@{
    NSFontAttributeName: [UIFont systemFontOfSize:16],
    NSForegroundColorAttributeName: UIColor.labelColor,
  }];
  return state;
}
UITextView *nativeText(RNUITextView *view) { return (UITextView *)view.contentView.subviews.firstObject; }
void applyText(RNUITextView *view, NSString *text) {
  [view updateState:textState(text) oldState:nullptr];
  [view finalizeUpdates:0];
}
RNUITextView *paragraph(NSString *prefix, CGRect frame) {
  RNUITextView *view = [[RNUITextView alloc] initWithFrame:frame];
  auto props = std::make_shared<RNUITextViewProps>();
  props->selectable = true;
  [view updateProps:props oldProps:nullptr];
  view->_eventEmitter = std::make_shared<RNUITextViewEventEmitter>();
  [view layoutSubviews];
  applyText(view, prefix);
  // Establish an initial paint for the before-fix implementation as well.
  // Every subsequent assertion deliberately omits drawRect/display callbacks.
  [view drawRect:view.bounds];
  check([nativeText(view).text isEqualToString:prefix], "initial prefix was not drawn");
  return view;
}

int runScenarios() {
  int passed = 0;
  const CGRect phoneFrame = CGRectMake(0, 0, 350, 220);
  NSString *complete = @"Task usage is scrollable. The complete response must remain visible after streaming finishes.";
  {
    RNUITextView *view = paragraph(@"Tas", phoneFrame);
    applyText(view, complete);
    check([nativeText(view).text isEqualToString:complete], "completed text still shows the streamed prefix without a redraw");
    passed++;
  }
  {
    RNUITextView *view = paragraph(complete, CGRectMake(0, 0, 28, 900));
    view.frame = phoneFrame;
    [view layoutSubviews];
    check(CGRectEqualToRect(nativeText(view).frame, view.contentView.bounds), "text frame retained the prefix width");
    auto emitter = std::dynamic_pointer_cast<const RNUITextViewEventEmitter>(view->_eventEmitter);
    check(emitter->lines.size() > 1 && emitter->lines.size() < 8, "TextKit did not rewrap at phone width without a redraw");
    passed++;
  }
  {
    RNUITextView *view = paragraph(@"select this phrase", phoneFrame);
    const NSRange selected = NSMakeRange(0, 6);
    nativeText(view).selectedRange = selected;
    [view finalizeUpdates:0];
    [view layoutSubviews];
    check(NSEqualRanges(nativeText(view).selectedRange, selected), "unchanged update cleared selection");
    applyText(view, @"select this phrase and its continuation");
    check(NSEqualRanges(nativeText(view).selectedRange, selected), "streamed continuation cleared selection");
    passed++;
  }
  {
    RNUITextView *view = paragraph(@"old conversation", phoneFrame);
    [view prepareForRecycle];
    applyText(view, complete);
    check([nativeText(view).text isEqualToString:complete], "recycled paragraph retained stale text");
    check(CGRectEqualToRect(nativeText(view).frame, view.contentView.bounds), "recycled paragraph retained zero geometry");
    passed++;
  }
  {
    RNUITextView *view = paragraph(@"69", phoneFrame);
    NSString *unicode = @"69% used. caf\u00e9 \U0001f3b5 fi e\u0301\nA second complete line.";
    applyText(view, unicode);
    auto emitter = std::dynamic_pointer_cast<const RNUITextViewEventEmitter>(view->_eventEmitter);
    std::string joined;
    for (const auto& line : emitter->lines) joined += line;
    check(joined == std::string(unicode.UTF8String), "Unicode glyph enumeration lost part of the rendered text");
    passed++;
  }
  {
    RNUITextView *view = paragraph(complete, phoneFrame);
    applyText(view, @"");
    check(nativeText(view).text.length == 0, "removed text remained visible");
    passed++;
  }
  {
    RNUITextView *view = paragraph(@"Tas", phoneFrame);
    [view updateState:textState(complete) oldState:nullptr];
    [view layoutSubviews];
    check([nativeText(view).text isEqualToString:complete], "layout callback did not apply pending text");
    passed++;
  }
  {
    RNUITextView *first = paragraph(@"Tas", phoneFrame);
    RNUITextView *second = paragraph(@"69", phoneFrame);
    applyText(first, complete);
    check([nativeText(second).text isEqualToString:@"69"], "another paragraph was changed");
    check([nativeText(first).text isEqualToString:complete], "selected paragraph remained stale");
    passed++;
  }
  return passed;
}

@interface TextTestAppDelegate : UIResponder <UIApplicationDelegate> @end
@implementation TextTestAppDelegate
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
  // UIKit is initialized, but no window/paint loop is needed to update text.
  dispatch_async(dispatch_get_main_queue(), ^{
    try {
      std::printf("AMBLE_UITEXTVIEW_PASS %d\n", runScenarios());
      std::fflush(stdout);
      std::exit(0);
    } catch (const std::exception& error) {
      std::fprintf(stderr, "AMBLE_UITEXTVIEW_FAIL %s\n", error.what());
      std::fflush(stderr);
      std::exit(1);
    }
  });
  return YES;
}
@end
int main(int argc, char **argv) {
  @autoreleasepool {
    return UIApplicationMain(argc, argv, nil, NSStringFromClass(TextTestAppDelegate.class));
  }
}
