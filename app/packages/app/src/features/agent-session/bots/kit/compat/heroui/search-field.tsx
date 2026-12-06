import { createContext, useContext, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { useBotsStrings } from "../../strings";
import { SearchField as AppSearchField } from "@/components/ui/search-field";
import { classStyleOf } from "../class-style";

interface SearchState {
  value: string;
  onChange: (text: string) => void;
  placeholder?: string;
}

const SearchContext = createContext<SearchState>({ value: "", onChange: () => undefined });

/**
 * A search field built from parts (group, icon, input, clear button), as the component library
 * composes it. Amble's search field draws all the parts at once, from the input's placeholder.
 */
function SearchFieldRoot({
  value,
  onChange,
  className,
  children,
}: {
  value: string;
  onChange: (text: string) => void;
  className?: string;
  children: ReactNode;
}) {
  const state = useMemo(() => ({ value, onChange }), [onChange, value]);
  return (
    <SearchContext.Provider value={state}>
      <View style={classStyleOf(className)}>{children}</View>
    </SearchContext.Provider>
  );
}

function Group({ children }: { children: ReactNode; className?: string }) {
  return children;
}

function SearchIcon(_props: { className?: string }) {
  return null;
}

function ClearButton(_props: { className?: string }) {
  return null;
}

function Input({ placeholder = "" }: { placeholder?: string; className?: string }) {
  const { value, onChange } = useContext(SearchContext);
  const { t } = useBotsStrings();
  return (
    <AppSearchField
      value={value}
      onChangeText={onChange}
      placeholder={t(placeholder)}
      clearAccessibilityLabel={t("Clear search")}
      fullWidth
    />
  );
}

export const SearchField = Object.assign(SearchFieldRoot, {
  Group,
  SearchIcon,
  Input,
  ClearButton,
});
