import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      category: z.enum(['Software Engineering', 'Product & Leadership']),
      order: z.number(),
      summary: z.string(),
      role: z.string(),
      timeline: z.string(),
      stack: z.array(z.string()),
      cover: image(),
      coverAlt: z.string(),
      links: z
        .array(z.object({ label: z.string(), href: z.string().url() }))
        .default([]),
      // Optional. When set, the project page shows a 30-second view plus a Systems view (the Markdown body).
      brief: z
        .object({
          metrics: z.array(z.object({ value: z.string(), label: z.string() })).max(4),
          pipeline: z.array(z.object({ stage: z.string(), detail: z.string(), exit: z.string().optional() })),
          decisions: z.array(z.object({ label: z.string(), text: z.string() })),
          coverCaption: z.string().optional(),
        })
        .optional(),
    }),
});

// Long-form write-ups, served at /projects/<filename>/deep-dive/. The filename must match a project.
const deepDives = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/deep-dives' }),
  schema: z.object({ title: z.string(), summary: z.string() }),
});

export const collections = { projects, deepDives };
