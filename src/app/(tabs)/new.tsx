import { Redirect } from 'expo-router';

/** Placeholder: the centre tab button opens the /post flow directly. */
export default function PostTab() {
  return <Redirect href="/post-job" />;
}
