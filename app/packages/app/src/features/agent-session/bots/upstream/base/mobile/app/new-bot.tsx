import { router } from "@/features/agent-session/bots/kit/compat/expo-router";
import { Button } from "@/features/agent-session/bots/kit/compat/heroui/button";
import { Description } from "@/features/agent-session/bots/kit/compat/heroui/description";
import { Input } from "@/features/agent-session/bots/kit/compat/heroui/input";
import { Label } from "@/features/agent-session/bots/kit/compat/heroui/label";
import { TextArea } from "@/features/agent-session/bots/kit/compat/heroui/text-area";
import { TextField } from "@/features/agent-session/bots/kit/compat/heroui/text-field";
import { useState } from "react";
import { ORGANIZATION_ID } from "../src/api";
import { createBot } from "../src/api/generated/bots/bots";
import {
  BotLookField,
  Notice,
  Screen,
  ScrollScreen,
  SheetTitle,
  useNewBotComputer,
} from "../src/components";

/**
 * New Bot: a look, a name, what it does, and how it should work. It runs inside Amble and is yours
 * alone until you share it from Amble on your computer.
 */
export default function NewBot() {
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [mascot, setMascot] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const computer = useNewBotComputer();
  const ready = name.trim() && !busy && !computer.blocked;
  async function create() {
    setBusy(true);
    setError("");
    try {
      const { bot } = await createBot(ORGANIZATION_ID, {
        name: name.trim(),
        title: title.trim(),
        roleDescription: title.trim(),
        visibility: "private",
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
        ...(mascot ? { mascot } : {}),
        ...(computer.serverId ? { runsOn: computer.serverId } : {}),
      });
      router.dismiss();
      router.push({ pathname: "/bot", params: { botId: bot.id } });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Couldn't create the Bot. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    // The title stays put above the form: in the form, the keyboard scrolling to Name would cut it off.
    <Screen>
      <SheetTitle title="New Bot" />
      <ScrollScreen className="gap-5">
        <Notice message={error} />
        <BotLookField choice={mascot} onChange={setMascot} />
        <TextField isRequired>
          <Label>Name</Label>
          <Input
            placeholder="Research"
            value={name}
            onChangeText={setName}
            autoFocus
          />
        </TextField>
        <TextField>
          <Label>What it does</Label>
          <Input
            placeholder="Finds and sums up what's out there"
            value={title}
            onChangeText={setTitle}
          />
        </TextField>
        <TextField>
          <Label>Instructions</Label>
          <TextArea
            placeholder="How it should work, what to check first, what to leave alone."
            value={instructions}
            onChangeText={setInstructions}
          />
          <Description>You can change these later.</Description>
        </TextField>
        {computer.field}
        <Button isDisabled={!ready} onPress={() => void create()}>
          Create
        </Button>
      </ScrollScreen>
    </Screen>
  );
}
