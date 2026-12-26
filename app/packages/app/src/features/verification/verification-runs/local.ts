import AsyncStorage from "@/storage/legacy-key-storage";
import { createVerificationRunJournal } from "./persistence";

// Construction performs no reads, subscriptions or privileged work.
export const verificationRunJournal = createVerificationRunJournal(AsyncStorage);
