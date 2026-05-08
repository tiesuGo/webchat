import { Show } from '@clerk/nextjs';
import Chat from './chat-client';

export default function Page() {
  return (
    <>
      <Show when="signed-out">
        <section className="landing">
          <h1>webchat</h1>
          <p>Sign in or sign up to start chatting.</p>
        </section>
      </Show>
      <Show when="signed-in">
        <Chat />
      </Show>
    </>
  );
}
