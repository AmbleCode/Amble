import { Redirect, router } from "@/features/agent-session/bots/kit/compat/expo-router";
import { ORGANIZATION_ID } from "../src/api";
import { listSkills } from "../src/api/generated/skills/skills";
import { authClient } from "../src/auth";
import {
  EmptyState,
  Notice,
  Row,
  Rows,
  ScrollScreen,
  Section,
  LoadMore,
} from "../src/components";
import { IconBook } from "../src/icons";
import { mayChange } from "../src/skill-form";
import { useFocusRefresh } from "../src/use-focus-refresh";
import { useLoad } from "../src/use-load";
import { useLoadPages } from "../src/use-load-pages";
import { usePull } from "../src/use-pull";
import { whoChangesSkills } from "../src/your-skills";

/**
 * Skills: what your Bots know how to do. A skill changes only when a Bot proposes it and the person approves it,
 * so these screens read skills and offer no way to write one.
 */
export default function Skills() {
  const { data: session, isPending } = authClient.useSession();
  const sessionId = session?.user.id;
  // A page at a time: the organization's skills can run long.
  const skills = useLoadPages(
    {
      queryKey: ["skills", "all"],
      readPage: async (page) => {
        const answer = await listSkills(ORGANIZATION_ID, page);
        return { items: answer.skills, nextCursor: answer.nextCursor };
      },
    },
    Boolean(session),
  );
  // Whose skills this person may change: read once per person.
  const whoChanges = useLoad(
    {
      queryKey: ["skills", "who", sessionId],
      queryFn: () => whoChangesSkills(sessionId),
    },
    Boolean(session),
  );
  // Back from another screen: the list shows what changed.
  useFocusRefresh(skills.refresh);
  const pull = usePull(skills.refresh, whoChanges.refresh);
  if (!session && !isPending) return <Redirect href="/" />;
  const all = skills.data ?? [];
  const who = whoChanges.data ?? {
    personId: undefined,
    edition: undefined,
  };
  const yours = all.filter((skill) => mayChange(skill, who));
  // The Bots' skills. Another person's own skill isn't listed.
  const organization = all.filter(
    (skill) => skill.ownerId === null && !mayChange(skill, who),
  );
  const open = (slug: string) =>
    router.push({ pathname: "/skill", params: { slug } });
  return (
    <ScrollScreen refreshing={pull.refreshing} onRefresh={pull.onRefresh}>
      <Notice message={skills.error ?? whoChanges.error} />
      {yours.length ? (
        <Section title="Your skills">
          <Rows>
            {yours.map((skill) => (
              <Row
                key={skill.slug}
                icon={IconBook}
                title={skill.title}
                description={skill.summary || `/${skill.slug}`}
                onPress={() => open(skill.slug)}
              />
            ))}
          </Rows>
        </Section>
      ) : null}
      {organization.length ? (
        <Section title="Your Bots' skills">
          <Rows>
            {organization.map((skill) => (
              <Row
                key={skill.slug}
                icon={IconBook}
                title={skill.title}
                description={skill.summary || `/${skill.slug}`}
                onPress={() => open(skill.slug)}
              />
            ))}
          </Rows>
        </Section>
      ) : null}
      <LoadMore
        more={skills.more}
        loading={skills.loadingMore}
        onPress={() => void skills.loadMore()}
      />
      {skills.data && !yours.length && !organization.length ? (
        <EmptyState
          icon={IconBook}
          title="No skills yet"
          description="Bots propose skills as they work. Each one is yours to approve or decline."
        />
      ) : null}
    </ScrollScreen>
  );
}
