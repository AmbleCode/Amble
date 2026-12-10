import { Text, View } from "react-native";
import type {
  PeopleBoard,
  PeopleCommand,
  PeopleResponse,
  PluginPeopleAccount,
} from "@lyre/plugin/client";
import { Card, L, Row, useStyles } from "../ui";

export type PeopleRun = (
  command: PeopleCommand,
  onRefused?: (code: string) => void,
) => Promise<PeopleResponse | null>;

export const TEAM_SETTINGS = "Settings > Account > Team";

/** Read only: the account's team is the one member list, and it is managed in Settings. */
export function TeamMembers({
  account,
  board,
}: {
  account: PluginPeopleAccount;
  board: PeopleBoard;
}) {
  const s = useStyles();
  return (
    <View style={L.stack4}>
      <Text style={s.title}>People in {board.name}</Text>
      <Text style={s.small}>
        Add or remove people and set roles in {TEAM_SETTINGS}. Removal ends access to this
        team&apos;s tasks; recorded tasks remain for its other members.
      </Text>
      <Card>
        {board.members.map((member, index) => (
          <Row key={member.userId} first={index === 0}>
            <View style={L.fill}>
              <Text style={s.textMedium}>
                {member.name}
                {member.userId === account.userId ? " (you)" : ""}
              </Text>
            </View>
          </Row>
        ))}
      </Card>
    </View>
  );
}
