import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Semver checker: npm ranges and versions | Klyro',
  description:
    'See which versions a range such as ^1.4.0 or ~2.1 takes in, sort versions in the right order and get the next major, minor or patch. Free.',
  about:
    'For finding out whether ^0.3.1 will pull in 0.4.0 (it will not) before npm does it for you. Paste a list of versions and a range and see which of them fit, in the right order, with pre-releases where they belong. The range is also said in words. The rules are those of npm and semver.org, checked against npm’s own code.',
}
