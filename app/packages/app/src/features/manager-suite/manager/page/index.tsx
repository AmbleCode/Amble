import { lazy, Suspense, type ComponentProps } from "react";
import { Redirect } from "expo-router";

const FullManagerScreen = lazy(async () => {
  const page = await import("../screen");
  return { default: page.ManagerScreen };
});

/** The Manager page is always available; host capability and permission checks stay with the screen. */
export function ManagerPage(props: ComponentProps<typeof FullManagerScreen>) {
  if (props.requestedContextId !== undefined)
    return (
      <Redirect
        href={`/h/${encodeURIComponent(
          props.serverId,
        )}/manager-context?managerContext=${encodeURIComponent(props.requestedContextId)}`}
      />
    );
  return (
    <Suspense fallback={null}>
      <FullManagerScreen {...props} />
    </Suspense>
  );
}
