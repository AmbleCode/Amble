// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Test files that mock "react-native-svg" spread ./react-native-svg-elements: importing this aliased file
// from inside its own mock factory would wait on itself.
export * from "./react-native-svg-elements";
export { default } from "./react-native-svg-elements";
