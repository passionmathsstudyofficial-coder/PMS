import { useState } from 'react';
import { Download, Eye, FileCheck2, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { API_BASE } from '@/lib/config';
import { useL10n } from '@/lib/i18n';
import { uiText } from '@/lib/uiLanguage.js';

export function OfficialQuestionPapers({ papers = [], heading = uiText('Official Question Papers') }) {
  const t = useL10n();
  const [downloadingPaperId, setDownloadingPaperId] = useState(null);
  const [downloadError, setDownloadError] = useState(null);
  const downloadablePapers = papers.filter((paper) => Boolean(paper.pdfUrl));

  const downloadPaper = async (paper) => {
    setDownloadingPaperId(paper._id);
    setDownloadError(null);
    try {
      const response = await fetch(`${API_BASE}/public/question-papers/${encodeURIComponent(paper._id)}/download`);
      if (!response.ok) {
        let message = '';
        try {
          const body = await response.json();
          message = body.message || body.error?.message || '';
        } catch {
          message = '';
        }
        throw new Error(message || uiText('The PDF is unavailable. Please try again later.'));
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error(uiText('The PDF is unavailable. Please try again later.'));
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `question-paper-${paper.year || paper._id}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      setDownloadError({
        id: paper._id,
        message: error.message || uiText('The PDF is unavailable. Please try again later.'),
      });
    } finally {
      setDownloadingPaperId(null);
    }
  };

  if (!downloadablePapers.length) return null;

  return (
    <section className="mb-12" aria-label={heading}>
      <div className="mb-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
          <FileCheck2 className="size-5 text-brand" />
          <span>{heading}</span>
        </h2>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {downloadablePapers.map((paper) => {
          const title = t(paper.paperDisplayTitle) || t(paper.title) || uiText('Official Question Paper');
          const viewText = t(paper.paperViewButtonText) || uiText('View Question Paper');
          const downloadText = t(paper.paperDownloadButtonText) || uiText('Download PDF');
          const isDownloading = downloadingPaperId === paper._id;
          return (
            <article
              key={paper._id}
              className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs transition hover:border-brand/40 hover:shadow-md"
            >
              <div>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <span className="rounded-lg bg-brand/10 px-2 py-0.5 text-xs font-extrabold text-brand">
                    {t(paper.paperCategory) || uiText('Official Question Paper')}
                  </span>
                  {paper.paperSet && (
                    <span className="rounded-lg border bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      {paper.paperSet}
                    </span>
                  )}
                </div>
                <h3 className="mb-1 line-clamp-2 text-sm font-bold text-foreground">{title}</h3>
                {t(paper.paperDescription) && (
                  <p className="mb-3 line-clamp-3 text-xs text-muted-foreground">
                    {t(paper.paperDescription)}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-2 border-t border-border/60 pt-4">
                <div className="flex items-center gap-2">
                  <Button asChild variant="outline" size="sm" className="flex-1 gap-1.5 text-xs font-bold">
                    <a href={paper.pdfUrl} target="_blank" rel="noopener noreferrer">
                      <Eye className="size-3.5" />
                      <span>{viewText}</span>
                    </a>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => downloadPaper(paper)}
                    disabled={isDownloading}
                    className="flex-1 gap-1.5 text-xs font-bold"
                  >
                    {isDownloading ? <LoaderCircle className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                    <span>{isDownloading ? uiText('Preparing download...') : downloadText}</span>
                  </Button>
                </div>
                {downloadError?.id === paper._id && (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {downloadError.message}
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
