// The one copy of the proactivity wording lives in the protocol package, which the server also
// imports; this is the shared Bots module's way to it (it may import only from `kit/` and itself).
export {
  PROACTIVITY_AIMS_LINES,
  PROACTIVITY_LOOK_LINES,
  PROACTIVITY_UNSEEN_LINES,
} from "@getpaseo/protocol/bot-proactivity-guidance";
