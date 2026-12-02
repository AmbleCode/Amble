import { Button } from "@/components/ui/button";
import { appleIcon } from "./provider-icons";

export function AppleSignInButton({ disabled, onPress }: { disabled: boolean; onPress(): void }) {
  return (
    <Button variant="outline" leftIcon={appleIcon} disabled={disabled} onPress={onPress}>
      Continue with Apple
    </Button>
  );
}
