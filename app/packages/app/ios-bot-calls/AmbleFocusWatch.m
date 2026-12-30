// Reads the Focus filter again each time the app comes forward (see AmbleFocusFilter.swift).
#import <UIKit/UIKit.h>

__attribute__((constructor)) static void AmbleWatchFocus(void) {
  [[NSNotificationCenter defaultCenter]
      addObserverForName:UIApplicationDidBecomeActiveNotification
                  object:nil
                   queue:[NSOperationQueue mainQueue]
              usingBlock:^(NSNotification *note) {
                Class hold = NSClassFromString(@"AmbleFocusHold");
                SEL refresh = NSSelectorFromString(@"refresh:");
                if (![hold respondsToSelector:refresh]) return;
                void (*call)(id, SEL, void (^)(void)) = (void *)[hold methodForSelector:refresh];
                call(hold, refresh, ^{});
              }];
}
