import { auth } from '@clerk/nextjs/server';
import Chat from './chat-client';

export default async function Page() {
  const { userId } = await auth();

  if (!userId) {
    return (
      <section className="landing">
        <h1>webchat</h1>
        <p>Sign in or sign up to start chatting.</p>
      </section>
    );
  }

  return <Chat />;
}
