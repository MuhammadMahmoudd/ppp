import { Redirect } from 'expo-router';

/** An unknown or old address opens the app instead of staying on the loading heart. */
export default function NotFound() {
  return <Redirect href="/" />;
}
