import { Project, ProjectCategory } from '../types';

/**
 * Tabs shown along the top of the projects window, in order.
 * Add a new one here, then tag projects with its `id` below.
 * ("all" is added automatically as the first tab.)
 */
export const projectCategories: ProjectCategory[] = [
  { id: 'ml',       label: 'machine learning' },
  { id: 'webdev',   label: 'web dev' },
  { id: 'gamedev',  label: 'game dev' },
  { id: 'hardware', label: 'hardware' },
];

const projects: Project[] = [
  {
    title: "guideline",
    tagline: "an augmented reality tool for breadboarding",
    categories: ["hardware", "ml", "webdev"],
    technologies: ["kotlin", "opencv", "next.js", "typescript", "mongodb"],
    link: "https://dorahacks.io/buidl/26350",
    video: "/thumbnails/guideline.mp4",
  },
  {
    title: "trivialguessr",
    tagline: "trivia x geoguessr",
    categories: ["webdev"],
    technologies: ["next.js", "typescript", "gcp", "supabase", "postgres", "python"],
    link: "https://www.trivialguessr.com/",
    video: "/thumbnails/trivial2.mp4",
  },
  {
    title: "phuture",
    tagline: "pokemon-go for wildlife",
    categories: ["ml", "gamedev", "webdev"],
    technologies: ["python", "numpy", "pandas", "pytorch", "unity", "c#", "supabase", "rabbitmq", "redis", "docker", "express", "node.js"],
    link: "https://phutureai.com/",
    video: "/thumbnails/phuture.mp4",
  },
  {
    title: "identibear",
    tagline: "a memory companion for dementia patients",
    categories: ["ml"],
    technologies: ["python", "keras", "opencv"],
    link: "https://devpost.com/software/identibear-your-memory-companion",
    video: "/thumbnails/identibear.mp4",
  },
  {
    title: "chroma",
    tagline: "css for photoshop",
    categories: ["webdev"],
    technologies: ["typescript", "adobe developer"],
    link: "https://devpost.com/software/chroma-lf4x3a",
    video: "/thumbnails/chroma.mp4",
  },
  {
    title: "heartbeat hunters",
    tagline: "remote photoplethysmography for deepfake detection",
    categories: ["ml"],
    technologies: ["python", "opencv", "numpy", "scipy", "cupy", "pandas"],
    link: "https://andyduong.dev/images/poster.pdf",
    image: "/thumbnails/heartbeat.png",
  },
  {
    title: "hush.",
    tagline: "a horror game, but the monster can hear you..",
    categories: ["gamedev"],
    technologies: ["unity", "c#", "blender"],
    link: "https://taikai.network/en/hackbox/hackathons/hawkhacks/projects/clwdkikdn0f6muc01ulagna1o/idea",
    video: "/thumbnails/hush.mp4",
  },
  {
    title: "a slower speed of light",
    tagline: "a webport and optimized version of MIT's",
    categories: ["gamedev"],
    technologies: ["unity", "assetripper", "c#", "blender"],
    link: "https://theandelope.itch.io/a-slower-speed-of-light",
    video: "/thumbnails/aslowerspeed.mp4",
  },
  {
    title: "neo developer league",
    tagline: "raised $12k, backed by convictional (yc w19)",
    categories: ["webdev"],
    technologies: ["python", "supabase", "sendgrid"],
    link: "https://neoleague.dev/",
    video: "/thumbnails/neodev.mp4",
  },
];

export const projectsData = { projects };
