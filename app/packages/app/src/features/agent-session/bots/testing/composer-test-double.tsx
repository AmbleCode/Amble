/** Layout/state test double only. Product/capture acceptance uses BotsStartComposer. */
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { DotsWorkspaceActions } from "../dot-home";
import { emptyDotsData, type DotsData, type Dot } from "../model";
import { validBotsSource } from "../composer-source";
type Actions = Omit<DotsWorkspaceActions, "renderComposer">;
function ComposerTestDouble({
  dot,
  header,
  onChange,
  actions,
  getData,
}: {
  dot: Dot;
  header: React.ReactNode;
  onChange(text: string): void;
  actions: Actions;
  getData(): DotsData;
}) {
  const [text, setText] = useState(getData().tasks[dot.id] ?? "");
  const edit = useCallback(
    (value: string) => {
      setText(value);
      onChange(value);
    },
    [onChange],
  );
  const submit = useCallback(() => actions.prepareChat(dot, text, null), [actions, dot, text]);
  const data = getData();
  return (
    <View testID="chords-composer-test-double">
      <Text>Amble composer test double</Text>
      {header}
      <FormTextInput
        accessibilityLabel="Specialist task"
        initialValue={text}
        multiline
        onChangeText={edit}
      />
      <Button
        accessibilityLabel="Prepare chat"
        disabled={
          actions.preparing ||
          !dot.name.trim() ||
          !text.trim() ||
          !validBotsSource(data.taskSources?.[dot.id]) ||
          data.chats.length >= 512
        }
        onPress={submit}
      >
        Send (test double)
      </Button>
    </View>
  );
}
export function withComposerTestDouble<T extends Actions>(
  actions: T,
  getData: () => DotsData = emptyDotsData,
): Omit<T, "renderComposer"> & Pick<DotsWorkspaceActions, "renderComposer"> {
  return {
    ...actions,
    renderComposer: (dot, _page, header, onChange) => (
      <ComposerTestDouble
        key={dot.id}
        dot={dot}
        header={header}
        onChange={onChange}
        actions={actions}
        getData={getData}
      />
    ),
  };
}
