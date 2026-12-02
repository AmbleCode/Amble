import AsyncStorage from "@react-native-async-storage/async-storage";
import { createVerificationRunJournal } from "./persistence";

// Construction performs no reads, subscriptions or privileged work.
export const verificationRunJournal = createVerificationRunJournal(AsyncStorage);
