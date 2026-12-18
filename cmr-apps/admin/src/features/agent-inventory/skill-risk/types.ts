/** Skill shape read from the Agent Details `cat_skills` JSON. The scanner (scanner/scanSkill) uses it as is. */
export interface SkillPackageFile {
  name: string;
  encoding?: string;
  content?: string;
  contentOmitted?: boolean;
}

export interface Skill {
  Name: string;
  Description: string;
  content: string;
  hasPackage: boolean;
  package?: SkillPackageFile[];
}
