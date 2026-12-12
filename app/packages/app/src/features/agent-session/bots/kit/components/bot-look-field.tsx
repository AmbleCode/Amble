import { BotLookPicker } from "../../bot-look-picker";

/** The appearance choice for a Bot that is not made yet: Amble's own picker, as New bot shows it. */
export function BotLookField({
  choice,
  onChange,
}: {
  choice: string | undefined;
  onChange(choice: string | undefined): void;
}) {
  return <BotLookPicker dotId="new-bot-preview" choice={choice} onChange={onChange} />;
}
