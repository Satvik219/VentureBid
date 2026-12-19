// History server se aati hai taaki access revoke hone ke baad purane sources dobara surface na hon.
import { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { StartupChatMascot } from '@/components/StartupChatMascot';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { errorMessage } from '@/services/api';

const suggestions = [
  'What problem does this startup solve?',
  'What is the business model?',
  'Which financial figures are projections?',
];
const labels = {
  supported: 'Supported',
  partially_supported: 'Partially supported',
  insufficient_evidence: 'Insufficient evidence',
  sources_only: 'Source excerpts',
};

export function StartupChat({ startupId, onSource }) {
  const { request } = useAuth();
  const path = '/startups/' + startupId + '/chat';
  const history = useResource(path + '/history', request);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const [last, setLast] = useState('');
  const messages = history.data?.messages ?? [];

  async function ask(text) {
    if (pending || text.trim().length < 4) return;
    setLast(text);
    setPending(true);
    setFailure('');
    try {
      await request(path, { method: 'POST', data: { question: text }, timeout: 95000 });
      setQuestion('');
      history.retry();
    } catch (error) {
      setFailure(errorMessage(error, 'The question could not be answered.'));
      history.retry();
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className="startup-chat-card card min-w-0 space-y-4 pt-16"
      aria-label="Ask This Startup"
    >
      <StartupChatMascot />
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <MessageSquareText size={18} className="text-primary" aria-hidden="true" />
        Ask This Startup
      </h2>
      <p className="text-sm text-muted-foreground">
        Ask a due diligence question about the documents you can access.
      </p>
      <div className="flex flex-wrap gap-2">
        {[
          ...new Set(
            messages.at(-1)?.suggestedQuestions?.length
              ? messages.at(-1).suggestedQuestions
              : suggestions,
          ),
        ].map((text) => (
          <Button
            variant="outline"
            key={text}
            disabled={pending}
            className="h-auto max-w-full whitespace-normal text-left"
            onClick={() => ask(text)}
          >
            {text}
          </Button>
        ))}
      </div>
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
      >
        <label className="block text-sm">
          Your question
          <textarea
            className="field mt-1 w-full"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            minLength={4}
            maxLength={1500}
            rows={3}
            required
            disabled={pending}
          />
        </label>
        <Button variant="solid" type="submit" disabled={pending}>
          Ask question
        </Button>
      </form>
      {last && (pending || failure || history.loading) && (
        <div className="rounded-lg border border-border p-3 text-sm">
          <p className="break-words font-semibold">{last}</p>
          {failure ? (
            <>
              <p role="alert" className="field-error mt-2">
                {failure}
              </p>
              <Button className="mt-2" variant="outline" onClick={() => ask(last)}>
                Retry question
              </Button>
            </>
          ) : (
            <p role="status" className="mt-2 text-muted-foreground">
              Looking up evidence…
            </p>
          )}
        </div>
      )}
      {history.loading && !last && (
        <p className="text-sm" role="status">
          Loading conversation…
        </p>
      )}
      {history.error && (
        <Button variant="outline" onClick={history.retry}>
          Retry loading conversation
        </Button>
      )}
      {messages.length > 0 && (
        <ol className="max-h-[32rem] space-y-3 overflow-auto" aria-label="Conversation">
          {[...messages].reverse().map((message) => (
            <li key={message.id} className="rounded-lg border border-border p-3 text-sm">
              <p className="break-words font-semibold">{message.question}</p>
              <p className="mt-2 text-xs font-medium text-primary">
                {labels[message.evidenceStatus]}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words leading-6">{message.answer}</p>
              {message.limitations?.map((limit) => (
                <p key={limit} className="mt-1 break-words text-xs text-muted-foreground">
                  {limit}
                </p>
              ))}
              {message.evidenceStatus === 'sources_only' && (
                <Button
                  className="mt-2"
                  variant="outline"
                  disabled={pending}
                  onClick={() => ask(message.question)}
                >
                  Try generating an answer again
                </Button>
              )}
              {message.citations?.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {message.citations.map((citation) => (
                    <li key={citation.chunkId}>
                      <button
                        type="button"
                        className="text-link break-words text-left text-xs"
                        onClick={() =>
                          onSource(citation.documentId, citation.documentName, citation.pageNumber)
                        }
                      >
                        {citation.documentName} · page {citation.pageNumber}
                      </button>
                      <p className="break-words text-xs text-muted-foreground">{citation.quote}</p>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
