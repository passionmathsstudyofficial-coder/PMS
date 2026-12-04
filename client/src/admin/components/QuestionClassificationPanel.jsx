import { useMemo } from 'react';
import { Sparkles, RefreshCw, AlertTriangle, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { uiText } from '@/lib/uiLanguage.js';
import { useUiLanguage } from '@/lib/useUiTranslation.jsx';
import {
  getQuestionTypeBadge,
  questionHtmlToPlainText,
  summarizeExtractedQuestions,
} from '@/lib/questionClassifier.js';

/**
 * Reusable Question Detection & Automatic Classification panel shared across
 * CMS question paper editors (PYQ, CBSE Sample Papers, Extra Questions, VVI, Legacy & StudyCMS).
 */
export function QuestionClassificationPanel({
  extractedQuestions = [],
  onReprocess,
  onUpdateItem,
}) {
  useUiLanguage();

  const classificationSummary = useMemo(
    () => summarizeExtractedQuestions(extractedQuestions),
    [extractedQuestions],
  );

  return (
    <div className="rounded-2xl border border-purple-500/30 bg-purple-500/[0.03] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-foreground flex items-center gap-2">
            <Sparkles className="size-4 text-purple-600 dark:text-purple-400" />
            <span>{uiText("Automatic Question Classification & Mark Breakdown")}</span>
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {uiText("Questions are automatically detected and classified: VSA (1–2M), Short (3M), Long (4–6M), and Case Study (4–5M). Review or override marks and types below:")}
          </p>
        </div>

        {onReprocess && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onReprocess}
            className="gap-1.5 text-xs font-bold border-purple-500/30 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 cursor-pointer"
          >
            <RefreshCw className="size-3.5" />
            <span>{uiText("Reprocess Classification")}</span>
          </Button>
        )}
      </div>

      {extractedQuestions?.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-border/50 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-foreground">
              {uiText("Detected Questions")}: <strong>{classificationSummary.total}</strong>
            </span>
            <span className="rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 px-2.5 py-0.5 font-bold border border-blue-500/20">
              {uiText("VSA (1–2M)")}: {classificationSummary.vsa}
            </span>
            <span className="rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 font-bold border border-emerald-500/20">
              {uiText("Short (3M)")}: {classificationSummary.short}
            </span>
            <span className="rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 font-bold border border-amber-500/20">
              {uiText("Long (4+M)")}: {classificationSummary.long}
            </span>
            <span className="rounded-full bg-purple-500/10 text-purple-700 dark:text-purple-300 px-2.5 py-0.5 font-bold border border-purple-500/20">
              {uiText("Case Study")}: {classificationSummary.case_study}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            {extractedQuestions.map((qItem, idx) => (
              <span
                key={`mark-chip-${idx}`}
                className="rounded-md bg-muted/60 px-2 py-0.5 font-semibold text-foreground/80 border border-border/60"
              >
                {uiText("Question")} {qItem.questionNumber || idx + 1}: {qItem.marks} {Number(qItem.marks) === 1 ? uiText('Mark') : uiText('Marks')}
              </span>
            ))}
          </div>
        </div>
      )}

      {extractedQuestions?.length > 0 ? (
        <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
          {extractedQuestions.map((qItem, idx) => {
            const plainText = questionHtmlToPlainText(qItem.questionHtml);
            const snippet = plainText.length > 140 ? `${plainText.substring(0, 140)}...` : plainText;
            const badge = getQuestionTypeBadge(qItem.questionType, qItem.marks);

            return (
              <div
                key={`extracted-${idx}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-border/80 bg-card shadow-2xs hover:border-brand/40 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="inline-flex items-center justify-center rounded-lg bg-brand px-2 py-0.5 text-xs font-black text-white shrink-0">
                      #{qItem.questionNumber || idx + 1}
                    </span>
                    <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold border', badge.color)}>
                      {uiText(badge.label)} · {qItem.marks} {Number(qItem.marks) === 1 ? uiText('Mark') : uiText('Marks')}
                    </span>
                    {qItem.needsReview ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold border border-amber-500/20">
                        <AlertTriangle className="size-2.5" />
                        {uiText("Review Flagged")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold border border-emerald-500/20">
                        <Check className="size-2.5" />
                        {uiText("Classified")}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {snippet || uiText("Question content parsed from editor")}
                  </p>
                </div>

                {onUpdateItem && (
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1">
                      <label className="text-[11px] font-bold text-muted-foreground">{uiText("Marks")}:</label>
                      <input
                        type="number"
                        min="1"
                        max="20"
                        value={qItem.marks ?? 2}
                        onChange={(e) => onUpdateItem(idx, { marks: Number(e.target.value) })}
                        className="w-14 h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold text-center"
                      />
                    </div>

                    <div className="flex items-center gap-1">
                      <label className="text-[11px] font-bold text-muted-foreground">{uiText("Type")}:</label>
                      <select
                        value={qItem.questionType || 'short'}
                        onChange={(e) => onUpdateItem(idx, { questionType: e.target.value })}
                        className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold cursor-pointer"
                      >
                        <option value="vsa">{uiText("VSA (1–2 Marks)")}</option>
                        <option value="short">{uiText("Short (3 Marks)")}</option>
                        <option value="long">{uiText("Long (4–6 Marks)")}</option>
                        <option value="case_study">{uiText("Case Study (4–5 Marks)")}</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border/70 p-4 text-center text-xs text-muted-foreground">
          {uiText("Type or paste questions in the editor above, then click 'Reprocess Classification' or insert the template to automatically extract and classify questions.")}
        </div>
      )}
    </div>
  );
}
