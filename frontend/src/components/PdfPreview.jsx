// Authorized PDF bytes canvas par render hote hain, browser PDF plugin ki zaroorat nahi hoti.
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export function PdfPreview({ name, pdf, url, page: initialPage, onClose }) {
  const [document, setDocument] = useState(null);
  const [page, setPage] = useState(initialPage ?? 1);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pageResult, setPageResult] = useState(null);
  const canvasRef = useRef(null);
  const currentPage = document ? Math.max(1, Math.min(page, document.numPages)) : page;
  const ready = pageResult?.page === currentPage && pageResult.rendered;
  const failed = loadFailed || (pageResult?.page === currentPage && !pageResult.rendered);

  function goToPage(nextPage) {
    setPageResult(null);
    setPage(nextPage);
  }

  useEffect(() => {
    let active = true;
    let task;
    async function load() {
      try {
        const [{ getDocument, GlobalWorkerOptions, AnnotationMode }, bytes] = await Promise.all([
          import('pdfjs-dist'),
          pdf.arrayBuffer(),
        ]);
        if (!active) return;
        GlobalWorkerOptions.workerSrc = workerUrl;
        task = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false });
        const pdfDocument = await task.promise;
        if (active)
          setDocument({
            source: pdfDocument,
            numPages: pdfDocument.numPages,
            annotationMode: AnnotationMode.DISABLE,
          });
      } catch {
        if (active) setLoadFailed(true);
      }
    }
    void load();
    return () => {
      active = false;
      void task?.destroy().catch(() => {});
    };
  }, [pdf]);

  useEffect(() => {
    if (!document) return;
    let active = true;
    let renderTask;
    const canvas = canvasRef.current;
    async function renderPage() {
      try {
        const pdfPage = await document.source.getPage(currentPage);
        if (!active) return;
        const original = pdfPage.getViewport({ scale: 1 });
        const scale = Math.min(2, 1600 / Math.max(original.width, original.height));
        const viewport = pdfPage.getViewport({ scale });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        renderTask = pdfPage.render({ canvas, viewport, annotationMode: document.annotationMode });
        await renderTask.promise;
        if (active) setPageResult({ page: currentPage, rendered: true });
      } catch {
        if (active) setPageResult({ page: currentPage, rendered: false });
      }
    }
    void renderPage();
    return () => {
      active = false;
      renderTask?.cancel();
    };
  }, [document, currentPage]);

  return (
    <section className="rounded-lg border border-border p-3" aria-label="Authorized PDF preview">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="break-all text-sm font-semibold">{name}</h3>
        <div className="grid w-[10.5rem] grid-cols-2 gap-2">
          <Button asChild variant="outline" className="min-h-9 whitespace-nowrap px-2 text-xs">
            <a href={url + '#page=' + currentPage} target="_blank" rel="noopener noreferrer">
              Open PDF
            </a>
          </Button>
          <Button
            variant="outline"
            className="min-h-9 whitespace-nowrap px-2 text-xs"
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </div>
      {document && (
        <div className="mb-3 flex flex-col items-center gap-2">
          <div className="grid w-full grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="min-h-9 w-full whitespace-nowrap px-2 text-xs"
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
            >
              Previous page
            </Button>
            <Button
              variant="outline"
              className="min-h-9 w-full whitespace-nowrap px-2 text-xs"
              disabled={currentPage >= document.numPages}
              onClick={() => goToPage(currentPage + 1)}
            >
              Next page
            </Button>
          </div>
          <span
            className="whitespace-nowrap px-1 text-xs text-muted-foreground"
            aria-live="polite"
          >
            Page {currentPage} of {document.numPages}
          </span>
        </div>
      )}
      <div className="max-h-[65vh] min-h-24 overflow-auto rounded border border-border bg-muted">
        {failed ? (
          <p role="alert" className="p-4 text-sm">
            This page could not be previewed. Use Open PDF to view the document.
          </p>
        ) : (
          !ready && (
            <p role="status" className="p-4 text-sm text-muted-foreground">
              Loading page {currentPage}…
            </p>
          )
        )}
        <canvas
          key={currentPage}
          ref={canvasRef}
          hidden={!ready}
          role="img"
          aria-label={'PDF preview: ' + name + ', page ' + currentPage}
          className="mx-auto h-auto w-full max-w-[52rem] bg-white"
        />
      </div>
    </section>
  );
}
