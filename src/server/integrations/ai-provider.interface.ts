import { z } from "zod";

export const ExtractedDescriptionAttributesSchema = z.object({
  categoryHint: z.string().nullable().default(null),
  brand: z.string().nullable().default(null),
  model: z.string().nullable().default(null),
  color: z.string().nullable().default(null),
  material: z.string().nullable().default(null),
  shape: z.string().nullable().default(null),
  distinguishingFeatures: z.array(z.string()).default([]),
  summary: z.string().default(""),
});

export type ExtractedDescriptionAttributes = z.infer<
  typeof ExtractedDescriptionAttributesSchema
>;

export const ExtractedImageAttributesSchema = z.object({
  objectCategory: z.string().nullable().default(null),
  brand: z.string().nullable().default(null),
  model: z.string().nullable().default(null),
  color: z.string().nullable().default(null),
  shape: z.string().nullable().default(null),
  visualCharacteristics: z.array(z.string()).default([]),
  summary: z.string().default(""),
});

export type ExtractedImageAttributes = z.infer<
  typeof ExtractedImageAttributesSchema
>;

export const GeneratedVerificationQuestionSchema = z.object({
  questionText: z.string().min(5).max(400),
  category: z.string().min(2).max(60).default("identifying_detail"),
  expectedHintPrivate: z.string().max(400).default(""),
});

export const GeneratedQuestionsListSchema = z.object({
  questions: z.array(GeneratedVerificationQuestionSchema).min(1).max(5),
});

export type GeneratedVerificationQuestion = z.infer<
  typeof GeneratedVerificationQuestionSchema
>;

export const VerificationAssessmentSchema = z.object({
  recommendation: z.enum([
    "LIKELY_OWNER",
    "NEEDS_HUMAN_REVIEW",
    "UNLIKELY_OWNER",
  ]),
  confidence: z.number().min(0).max(1),
  reasoning: z.string().min(5).max(1500),
  perQuestionScores: z
    .array(
      z.object({
        questionId: z.string(),
        score: z.number().min(0).max(1),
        notes: z.string().max(400),
      })
    )
    .default([]),
});

export type VerificationAssessment = z.infer<
  typeof VerificationAssessmentSchema
>;

export interface MatchExplanationInput {
  lostTitle: string;
  lostDescription: string;
  foundTitle: string;
  foundDescription: string;
  confidenceScore: number;
  signals: {
    imageSimilarity: number;
    descriptionSimilarity: number;
    attributeSimilarity: number;
    locationSimilarity: number;
    timeSimilarity: number;
  };
  distanceKm: number | null;
  timeDiffHours: number;
}

export interface GenerateQuestionsInput {
  itemTitle: string;
  categoryName: string;
  publicDescription: string;
  privateDetails: string | null;
  distinguishingFeatures: string | null;
  brand: string | null;
  model: string | null;
  color: string | null;
}

export interface AssessVerificationInput {
  itemTitle: string;
  privateDetails: string | null;
  distinguishingFeatures: string | null;
  brand: string | null;
  model: string | null;
  color: string | null;
  qaPairs: Array<{
    questionId: string;
    questionText: string;
    expectedHintPrivate: string | null;
    answerText: string;
  }>;
}

export interface IAIIntelligenceProvider {
  isConfigured(): boolean;
  getProviderName(): string;
  analyzeDescription(
    title: string,
    description: string,
    itemType: "LOST" | "FOUND"
  ): Promise<ExtractedDescriptionAttributes | null>;
  analyzeImage(
    buffer: Buffer,
    mimeType: string,
    contextHint?: string
  ): Promise<ExtractedImageAttributes | null>;
  generateEmbedding(text: string): Promise<number[] | null>;
  generateMatchExplanation(input: MatchExplanationInput): Promise<string | null>;
  generateVerificationQuestions(
    input: GenerateQuestionsInput
  ): Promise<GeneratedVerificationQuestion[] | null>;
  assessVerificationAnswers(
    input: AssessVerificationInput
  ): Promise<VerificationAssessment | null>;
}
