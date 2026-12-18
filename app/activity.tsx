import { Redirect } from "expo-router";

// Keep old links usable without collecting a competing weekly estimate.
export default function ActivityRoute() {
  return <Redirect href="/assessment" />;
}
