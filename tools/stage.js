// The full-screen layout's backdrop: one borderless window over the whole main screen,
// showing the side panel's stage page in a web view, with the menu bar and the Dock hidden.
// raid.sh starts it, then places the game's borderless window on the page's game box.
//   osascript -l JavaScript tools/stage.js <url> <relayout file>
// Cmd-Q on it ends the raid (raid.sh watches for that); raid.sh also stops it when the game ends.
// When its screen changes size (mirroring turned on, a projector plugged in), it writes the
// relayout file and quits, and raid.sh starts the game again on a new stage laid out for it.
ObjC.import("Cocoa");
ObjC.import("WebKit");

// A borderless window can't take clicks and keys unless it says it can.
ObjC.registerSubclass({name: "StageWindow", superclass: "NSWindow", methods: {
  "canBecomeKeyWindow": {types: ["bool", []], implementation: () => true},
}});
// The question box takes its first click: without this, a click on the stage while the game is
// in front only brings the stage forward, and a second click puts the cursor in the box.
ObjC.registerSubclass({name: "StageWebView", superclass: "WKWebView", methods: {
  "acceptsFirstMouse:": {types: ["bool", ["id"]], implementation: () => true},
}});
// Presentation options only apply while this app is in front, so set them each time it is.
// When another app comes to the front (Cmd-Tab, a notification), the stage hides so that app
// isn't stuck behind a full-screen page; it comes back with the game (psdoom) or itself.
ObjC.registerSubclass({name: "StageDelegate", superclass: "NSObject", protocols: ["NSApplicationDelegate"], methods: {
  "applicationDidBecomeActive:": {types: ["void", ["id"]], implementation: () => {
    $.NSApplication.sharedApplication.presentationOptions = 2 | 8;  // hide the Dock and the menu bar
  }},
}});

// Which app is in front, checked twice a second: NSWorkspace's activation notifications never
// reach a JXA script's observer, but a timer runs. Only a change counts: the Terminal that ran
// raid.sh is still in front when the stage opens.
let lastFront = 0;
let win = null, screenFrame = "", relayoutFile = "";
function frameOf(screen) {
  if (screen.isNil()) return "";
  const f = screen.frame;
  return [f.origin.x, f.origin.y, f.size.width, f.size.height].join(" ");
}
function checkScreen() {
  if (frameOf(win.screen) === screenFrame) return;
  $(screenFrame).writeToFileAtomicallyEncodingError(relayoutFile, true, $.NSUTF8StringEncoding, null);
  $.NSApplication.sharedApplication.terminate(null);
}
function checkFront() {
  const app = $.NSApplication.sharedApplication;
  const front = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  if (front.isNil() || front.processIdentifier === lastFront) return;
  lastFront = front.processIdentifier;
  const exe = front.executableURL.isNil() ? "" : front.executableURL.lastPathComponent.js;
  const ours = exe === "psdoom" || front.processIdentifier === $.NSProcessInfo.processInfo.processIdentifier;
  if (ours) app.unhideWithoutActivation;
  else app.hide(null);
}

function run(argv) {
  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyRegular);
  const delegate = $.StageDelegate.alloc.init;
  app.delegate = delegate;
  const front = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  if (!front.isNil()) lastFront = front.processIdentifier;
  $.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(0.5, true, () => { checkFront(); if (relayoutFile) checkScreen(); });

  const menu = $.NSMenu.alloc.init, item = $.NSMenuItem.alloc.init, sub = $.NSMenu.alloc.init;
  sub.addItem($.NSMenuItem.alloc.initWithTitleActionKeyEquivalent("Quit", "terminate:", "q"));
  item.submenu = sub;
  menu.addItem(item);
  // An Edit menu, so the question box has Cmd-A, Cmd-C, Cmd-V, Cmd-X and Cmd-Z
  const edit = $.NSMenuItem.alloc.init, editMenu = $.NSMenu.alloc.initWithTitle("Edit");
  [["Undo", "undo:", "z"], ["Redo", "redo:", "Z"], ["Cut", "cut:", "x"], ["Copy", "copy:", "c"],
   ["Paste", "paste:", "v"], ["Select All", "selectAll:", "a"]]
    .forEach(([title, action, key]) => editMenu.addItem($.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(title, action, key)));
  edit.submenu = editMenu;
  menu.addItem(edit);
  app.mainMenu = menu;

  const frame = $.NSScreen.mainScreen.frame;
  win = $.StageWindow.alloc.initWithContentRectStyleMaskBackingDefer(
    frame, $.NSWindowStyleMaskBorderless, $.NSBackingStoreBuffered, false);
  win.backgroundColor = $.NSColor.blackColor;
  const view = $.StageWebView.alloc.initWithFrameConfiguration(
    $.NSMakeRect(0, 0, frame.size.width, frame.size.height), $.WKWebViewConfiguration.alloc.init);
  view.setValueForKey($.NSNumber.numberWithBool(false), "drawsBackground");  // black, not white, while it loads
  // Ignore the web view's cache: it would keep showing the panel page from before an update.
  view.loadRequest($.NSURLRequest.requestWithURLCachePolicyTimeoutInterval(
    $.NSURL.URLWithString(argv[0]), $.NSURLRequestReloadIgnoringLocalCacheData, 30));
  win.contentView = view;
  win.makeKeyAndOrderFront(null);
  screenFrame = frameOf(win.screen);
  relayoutFile = argv[1] || "";
  app.activateIgnoringOtherApps(true);
  app.run;
}
