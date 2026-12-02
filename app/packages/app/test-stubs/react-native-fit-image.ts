import { Image } from "react-native";

// The package is CommonJS that `require`s react-native, which Node resolves to the real Flow
// source and cannot parse. Unit tests render no images; keep the default export contract.
export default Image;
