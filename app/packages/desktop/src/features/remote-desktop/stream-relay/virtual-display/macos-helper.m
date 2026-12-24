// Amble's minimal CGVirtualDisplay host. The private declarations are adapted
// from DeskPad (MIT; see DeskPad-LICENSE.txt).
// This helper is for directly distributed macOS builds, not the Mac App Store.
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#include <dispatch/dispatch.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "custom-size-policy.h"

@interface CGVirtualDisplayMode : NSObject
- (instancetype)initWithWidth:(NSUInteger)width height:(NSUInteger)height refreshRate:(CGFloat)rate;
@end

@class CGVirtualDisplay;
static CGVirtualDisplay *ownedDisplay;

@interface CGVirtualDisplaySettings : NSObject
@property(retain, nonatomic) NSArray<CGVirtualDisplayMode *> *modes;
@property(nonatomic) unsigned int hiDPI;
@end

@interface CGVirtualDisplayDescriptor : NSObject
@property(retain, nonatomic) dispatch_queue_t queue;
@property(retain, nonatomic) NSString *name;
@property(nonatomic) unsigned int maxPixelsHigh;
@property(nonatomic) unsigned int maxPixelsWide;
@property(nonatomic) CGSize sizeInMillimeters;
@property(nonatomic) unsigned int serialNum;
@property(nonatomic) unsigned int productID;
@property(nonatomic) unsigned int vendorID;
@property(copy, nonatomic) void (^terminationHandler)(id, id);
@end

@interface CGVirtualDisplay : NSObject
@property(readonly, nonatomic) CGDirectDisplayID displayID;
- (instancetype)initWithDescriptor:(CGVirtualDisplayDescriptor *)descriptor;
- (BOOL)applySettings:(CGVirtualDisplaySettings *)settings;
@end

static BOOL supportedMode(NSUInteger width, NSUInteger height) {
  return width <= UINT32_MAX && height <= UINT32_MAX && ambleCustomDisplaySize((uint32_t)width, (uint32_t)height);
}

static void emit(NSString *value) {
  fprintf(stdout, "%s\n", value.UTF8String);
  fflush(stdout);
}

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    if (NSClassFromString(@"CGVirtualDisplay") == nil ||
        NSClassFromString(@"CGVirtualDisplayDescriptor") == nil ||
        NSClassFromString(@"CGVirtualDisplaySettings") == nil ||
        NSClassFromString(@"CGVirtualDisplayMode") == nil) {
      emit(@"unsupported");
      return 2;
    }
    if (argc == 2 && strcmp(argv[1], "--probe") == 0) {
      emit(@"supported");
      return 0;
    }
    if (argc == 2 && strcmp(argv[1], "--probe-custom") == 0) {
      emit(@"supported-custom-1");
      return 0;
    }
    if (argc == 2 && strcmp(argv[1], "--probe-refresh") == 0) {
      emit(@"supported-custom-refresh-1");
      return 0;
    }
    if (argc != 3 && argc != 4) return 2;
    char *widthEnd = NULL;
    char *heightEnd = NULL;
    unsigned long width = strtoul(argv[1], &widthEnd, 10);
    unsigned long height = strtoul(argv[2], &heightEnd, 10);
    if (*argv[1] == '\0' || *argv[2] == '\0' || *widthEnd != '\0' || *heightEnd != '\0' ||
        !supportedMode(width, height)) return 2;
    char *refreshEnd = NULL;
    unsigned long refreshHz = argc == 4 ? strtoul(argv[3], &refreshEnd, 10) : 60;
    if (refreshHz > UINT32_MAX || !ambleCustomDisplayRefresh((uint32_t)refreshHz) ||
        (argc == 4 && (*argv[3] == '\0' || *refreshEnd != '\0'))) return 2;

    CGVirtualDisplayDescriptor *descriptor = [CGVirtualDisplayDescriptor new];
    descriptor.queue = dispatch_get_main_queue();
    descriptor.name = @"Amble Virtual Screen";
    descriptor.maxPixelsWide = (unsigned int)width;
    descriptor.maxPixelsHigh = (unsigned int)height;
    descriptor.sizeInMillimeters = CGSizeMake(600, 340);
    descriptor.vendorID = 0x4c595245; // AMBLE
    descriptor.productID = 0x0001;
    descriptor.serialNum = arc4random();
    descriptor.terminationHandler = ^(id _unused, id _display) {};

    // The process is the owner. Releasing this object, or exiting after stdin
    // closes on an Electron crash, removes only the display it created.
    CGVirtualDisplay *display = [[CGVirtualDisplay alloc] initWithDescriptor:descriptor];
    if (display == nil || display.displayID == 0) return 3;
    CGVirtualDisplaySettings *settings = [CGVirtualDisplaySettings new];
    settings.hiDPI = 0;
    settings.modes = @[[[CGVirtualDisplayMode alloc] initWithWidth:width height:height refreshRate:refreshHz]];
    if (![display applySettings:settings]) return 3;
    ownedDisplay = display;
    emit([NSString stringWithFormat:@"display:%u", display.displayID]);

    // No command surface: closing stdin is the only normal stop request.
    // The owning Electron process can force-kill this child if it fails to exit.
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
      while (getchar() != EOF) {}
      dispatch_async(dispatch_get_main_queue(), ^{
        ownedDisplay = nil;
        exit(0);
      });
    });
    dispatch_main();
    return 0;
  }
}
