import { useMemo } from 'react';
import { CheckCircle2, FileQuestion, HelpCircle, Sparkles } from 'lucide-react';
import { RichContent } from '@/components/content/RichContent.jsx';
import { SolutionRenderer } from '@/components/content/SolutionRenderer.jsx';
import { StudyArticleContent } from '@/components/content/StudyArticleContent.jsx';
import { Figure } from '@/components/content/Figure.jsx';
import { uiTemplate, uiText } from '@/lib/uiLanguage.js';
import { useUiLanguage } from '@/lib/useUiTranslation.jsx';
import { useL10n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  getEffectiveExtractedQuestions,
  getQuestionTypeBadge,
  parseAndClassifyQuestions,
  parseQuestionPaperHtml,
} from '@/lib/questionClassifier.js';

/**
 * Dynamic Paper Badge & Label Generator based on page/category type.
 * - Previous Year Questions -> CBSE PYQ 2026
 * - Sample Papers -> CBSE Sample Paper 2026
 * - General/Other -> CBSE 2026
 */
export function getPaperBadgeLabel(pageType, year, board = 'CBSE', customLabel) {
  if (customLabel) return customLabel;
  const yearStr = year ? String(year).trim() : '';
  const boardPrefix = (board || 'CBSE').trim();
  const normType = String(pageType || '').toLowerCase().replace(/[-_]/g, '');

  // Previous Year Questions -> CBSE PYQ {year}
  if (
    normType === 'pyq' ||
    normType === 'previousyearquestions' ||
    normType === 'previousyearpaper'
  ) {
    return yearStr ? uiTemplate`${boardPrefix} PYQ ${yearStr}` : uiTemplate`${boardPrefix} PYQ`;
  }

  // Sample Papers -> CBSE Sample Paper {year}
  if (
    normType === 'samplepaper' ||
    normType === 'samplepapers' ||
    normType === 'cbsesamplepapers'
  ) {
    return yearStr ? uiTemplate`${boardPrefix} Sample Paper ${yearStr}` : uiTemplate`${boardPrefix} Sample Paper`;
  }

  // Extra Questions -> CBSE Extra Questions {year}
  if (normType === 'extraquestions' || normType === 'cbseextraquestions') {
    return yearStr ? uiTemplate`${boardPrefix} Extra Questions ${yearStr}` : uiTemplate`${boardPrefix} Extra Questions`;
  }

  // VVI / Important Questions -> CBSE Important Questions {year} or CBSE Board Special
  if (
    normType === 'vvi' ||
    normType === 'vviquestions' ||
    normType === 'important' ||
    normType === 'importantquestions'
  ) {
    return yearStr ? uiTemplate`${boardPrefix} Important Questions ${yearStr}` : uiTemplate`${boardPrefix} Board Special`;
  }

  // Default fallback
  return yearStr ? `${boardPrefix} ${yearStr}` : boardPrefix;
}

export { parseQuestionPaperHtml };

/**
 * Highlighting Question Card component.
 * Displays visually distinct question container with prominent question number,
 * page-based paper label (e.g. CBSE PYQ 2026 or CBSE Sample Paper 2026),
 * highlighted question statement, and answer/solution immediately underneath.
 */
export function QuestionItemCard({
  questionNumber,
  questionHtml,
  solutionHtml,
  answerHtml,
  markingSchemeHtml,
  blocks = [],
  year,
  board = 'CBSE',
  paperSet,
  marks,
  chapter,
  questionType,
  isHots,
  attachments = [],
  languageMode,
  onImageOpen,
  pageType = 'pyq',
  paperLabel,
}) {
  useUiLanguage();
  const t = useL10n();
  const badgeLabel = getPaperBadgeLabel(pageType, year, board, paperLabel);
  const typeBadge = questionType ? getQuestionTypeBadge(questionType, marks) : null;

  return (
    <article className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xs transition hover:border-brand/40 hover:shadow-md">
      {/* Question Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {badgeLabel && (
            <span className="inline-flex items-center rounded-lg bg-brand/10 border border-brand/20 px-3 py-1 text-xs font-extrabold text-brand shadow-2xs">
              {badgeLabel}
            </span>
          )}
          {typeBadge && (
            <span className={cn('inline-flex items-center rounded-lg px-2.5 py-0.5 text-[11px] font-bold border shadow-2xs', typeBadge.color)}>
              {uiText(typeBadge.label)}
            </span>
          )}
          {paperSet && (
            <span className="rounded-full border border-border/70 bg-card px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
              {paperSet}
            </span>
          )}
          {isHots && (
            <span className="rounded-full bg-red-500/10 border border-red-500/20 px-2 py-0.5 text-[11px] font-extrabold text-red-600 dark:text-red-400">
              {uiText("HOTS")}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 ml-auto text-xs">
          {marks ? (
            <span className="font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md">
              {marks} {Number(marks) === 1 ? uiText("Mark") : uiText("Marks")}
            </span>
          ) : null}
          {chapter && (
            <span className="font-semibold text-brand">
              {t(chapter.title)}
            </span>
          )}
        </div>
      </header>

      <div className="p-5 sm:p-6 space-y-5">
        {/* Highlighted Question Container */}
        {questionHtml && (
          <div className="rounded-xl border-l-4 border-amber-500 bg-gradient-to-r from-amber-500/10 via-amber-500/[0.03] to-transparent p-4 sm:p-5">
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-2">
              <FileQuestion className="size-4 text-amber-600 dark:text-amber-400" />
              <span>{uiText("Question Statement")}</span>
            </div>
            <RichContent
              html={questionHtml}
              className="text-base font-medium text-foreground leading-relaxed [&>h3]:text-base [&>h3]:font-bold [&>h3]:mb-2 [&>h4]:text-sm [&>h4]:font-semibold"
            />
          </div>
        )}

        {/* Attachments / Diagrams */}
        {attachments.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {attachments.map((a, i) => (
              <Figure
                key={a._id || i}
                media={a.media}
                alt={t(a.alt) || t(a.media?.alt)}
                caption={t(a.caption)}
                onOpen={onImageOpen ? () => onImageOpen(i) : undefined}
              />
            ))}
          </div>
        )}

        {/* Solution Immediately Underneath */}
        {solutionHtml && (
          <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-emerald-500/[0.02] to-transparent p-4 sm:p-5">
            <div className="flex items-center gap-2 mb-3 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
              <span>{uiText("Step-by-Step Solution & Mathematical Explanation")}</span>
            </div>
            <RichContent
              html={solutionHtml}
              className="text-sm text-foreground leading-relaxed [&>h4]:text-xs [&>h4]:font-bold [&>h4]:text-emerald-700 dark:[&>h4]:text-emerald-400 [&>h4]:mb-2"
            />
          </div>
        )}

        {/* Solution Blocks if provided via SolutionRenderer */}
        {!solutionHtml && blocks && blocks.length > 0 && (
          <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-emerald-500/[0.02] to-transparent p-4 sm:p-5">
            <div className="flex items-center gap-2 mb-3 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
              <span>{uiText("Step-by-Step Solution & Mathematical Explanation")}</span>
            </div>
            <SolutionRenderer blocks={blocks} languageMode={languageMode} />
          </div>
        )}

        {/* Short Final Answer & Marking Scheme fallback when no inline/block solution is present */}
        {!solutionHtml && (!blocks || blocks.length === 0) && answerHtml && (
          <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-emerald-500/[0.02] to-transparent p-4 sm:p-5">
            <div className="flex items-center gap-2 mb-2 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
              <span>{uiText("Answer / Solution")}</span>
            </div>
            <RichContent html={answerHtml} className="text-sm text-foreground leading-relaxed" />
          </div>
        )}

        {markingSchemeHtml && (
          <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5 text-xs">
            <p className="font-bold uppercase tracking-wider text-muted-foreground mb-1">{uiText("Marking Scheme")}</p>
            <RichContent html={markingSchemeHtml} />
          </div>
        )}
      </div>
    </article>
  );
}

/**
 * QuestionPaperContent accepts either:
 * - A single document (with html content that might have multiple questions)
 * - Or a list of question documents
 * And renders them with highlighted question boxes, prominent question numbers,
 * dynamic paper-based labels (CBSE PYQ 2026 vs CBSE Sample Paper 2026),
 * and answers immediately underneath.
 */
export function QuestionPaperContent({
  questions = [],
  defaultYear,
  board = 'CBSE',
  paperSet,
  pageType = 'pyq',
  paperLabel,
}) {
  const t = useL10n();

  return (
    <div className="space-y-6">
      {questions.map((q, idx) => {
        const rawContent = t(q.content || q.text, q.languageMode);
        const currentYear = q.year || defaultYear;
        const currentType = pageType || q.category || 'pyq';
        const effectiveExtracted = getEffectiveExtractedQuestions(q, rawContent);
        const answerHtml = '';
        const markingSchemeHtml = '';
        const hasExtras = Boolean(
          q.image?.url ||
          q.featuredImage?.url ||
          q.introduction?.en ||
          q.introduction?.hi ||
          q.formulas?.length ||
          (q.questionType === 'mcq' && q.mcqOptions?.length) ||
          q.introVideo ||
          q.video ||
          q.pdfFile?.url ||
          q.pdfUrl ||
          q.answer?.en ||
          q.answer?.hi ||
          q.markingScheme?.en ||
          q.markingScheme?.hi
        );

        // If document has classified extractedQuestions (or repaired multi-question parse)
        if (effectiveExtracted.length > 0) {
          return (
            <div key={q._id || idx} className="space-y-6">
              {effectiveExtracted.map((item, pIdx) => {
                const solHtml = t(item.solutionHtml, q.languageMode) || item.solutionHtml?.en || item.solutionHtml;
                return (
                  <QuestionItemCard
                    key={`${q._id || idx}-ext-${pIdx}`}
                    questionNumber={item.questionNumber}
                    questionHtml={t(item.questionHtml, q.languageMode) || item.questionHtml?.en || item.questionHtml}
                    solutionHtml={solHtml}
                    answerHtml={effectiveExtracted.length === 1 ? answerHtml : ''}
                    markingSchemeHtml={effectiveExtracted.length === 1 ? markingSchemeHtml : ''}
                    blocks={effectiveExtracted.length === 1 && !solHtml ? q.blocks : undefined}
                    year={currentYear}
                    board={q.board || board}
                    paperSet={q.paperSet || paperSet}
                    marks={item.marks || q.marks}
                    chapter={q.chapter}
                    questionType={item.questionType || q.questionType}
                    isHots={pIdx === 0 && q.isHots}
                    attachments={q.attachments}
                    languageMode={q.languageMode}
                    pageType={currentType}
                    paperLabel={paperLabel}
                  />
                );
              })}
              {hasExtras && (
                <div className="rounded-2xl border bg-card p-5 shadow-xs">
                  <StudyArticleContent record={q} question showContent={false} showAttachments={false} />
                </div>
              )}
            </div>
          );
        }

        // Single question in document
        const singleParsed = parseAndClassifyQuestions(rawContent)[0] || {
          questionNumber: q.number || String(idx + 1),
          questionHtml: rawContent,
          solutionHtml: '',
        };

        return (
          <div key={q._id || idx} className="space-y-4">
            <QuestionItemCard
              questionNumber={singleParsed.questionNumber || q.number || String(idx + 1)}
              questionHtml={singleParsed.questionHtml || rawContent}
              solutionHtml={singleParsed.solutionHtml}
              answerHtml={answerHtml}
              markingSchemeHtml={markingSchemeHtml}
              blocks={q.blocks}
              year={currentYear}
              board={q.board || board}
              paperSet={q.paperSet || paperSet}
              marks={q.marks ?? singleParsed.marks}
              chapter={q.chapter}
              questionType={q.questionType || singleParsed.questionType}
              isHots={q.isHots}
              attachments={q.attachments}
              languageMode={q.languageMode}
              pageType={currentType}
              paperLabel={paperLabel}
            />
            {hasExtras && (
              <div className="rounded-2xl border bg-card p-5 shadow-xs">
                <StudyArticleContent record={q} question showContent={false} showAttachments={false} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
