import { Hono } from 'hono';
import { cors } from 'hono/cors';

const app = new Hono().basePath('/resume-parser');

app.use('*', cors());

// ─── Core Parsing Logic ─────────────────────────────────────

const SKILL_KEYWORDS = {
  languages: ['javascript','typescript','python','java','kotlin','swift','go','rust','c++','c#','ruby','php','scala','r','matlab','dart','lua','perl','bash','shell','sql','html','css','sass','scss'],
  frameworks: ['react','vue','angular','svelte','next.js','nextjs','nuxt','express','fastapi','django','flask','spring','nestjs','laravel','rails','gin','echo','fiber','hono','remix','solid'],
  databases: ['mysql','postgresql','postgres','mongodb','redis','elasticsearch','dynamodb','firebase','supabase','sqlite','mariadb','cassandra','neo4j','influxdb','clickhouse','bigquery','snowflake'],
  cloud: ['aws','gcp','azure','cloudflare','vercel','netlify','heroku','digitalocean','linode','fly.io'],
  devops: ['docker','kubernetes','k8s','terraform','ansible','jenkins','github actions','gitlab ci','circleci','argocd','helm','prometheus','grafana','datadog','nginx','apache'],
  ai_ml: ['tensorflow','pytorch','scikit-learn','keras','hugging face','langchain','openai','llm','rag','vector db','pinecone','weaviate','pandas','numpy','matplotlib','seaborn','spark'],
  tools: ['git','jira','confluence','notion','figma','postman','swagger','graphql','rest api','grpc','kafka','rabbitmq','celery','redis','websocket','oauth','jwt'],
};

const ALL_SKILLS = Object.values(SKILL_KEYWORDS).flat();

const KOREAN_DEGREE_MAP = {
  '박사': 'PhD', '석사': 'Master', '학사': 'Bachelor', '전문학사': 'Associate',
  '고등학교': 'High School', '고졸': 'High School',
};

const ENGLISH_DEGREE_MAP = {
  'phd': 'PhD', 'doctorate': 'PhD', 'master': 'Master', 'msc': 'Master', 'mba': 'Master',
  'bachelor': 'Bachelor', 'bs': 'Bachelor', 'ba': 'Bachelor', 'be': 'Bachelor',
  'associate': 'Associate', 'high school': 'High School',
};

const EXPERIENCE_LEVELS = {
  entry: { min: 0, max: 2, labels: ['신입', '0년', '1년', '2년', 'entry', 'junior', 'fresher', 'graduate'] },
  mid: { min: 3, max: 5, labels: ['중견', '3년', '4년', '5년', 'mid', 'intermediate', 'associate'] },
  senior: { min: 6, max: 9, labels: ['시니어', '6년', '7년', '8년', '9년', 'senior', 'sr.', 'lead'] },
  principal: { min: 10, max: 99, labels: ['수석', '10년', '15년', '20년', 'principal', 'staff', 'director', 'vp', 'head of'] },
};

function extractSkills(text) {
  const lower = text.toLowerCase();
  const found = { languages: [], frameworks: [], databases: [], cloud: [], devops: [], ai_ml: [], tools: [] };
  for (const [category, skills] of Object.entries(SKILL_KEYWORDS)) {
    for (const skill of skills) {
      const regex = new RegExp(`(?<![a-z0-9])${skill.replace(/\./g, '\\.')}(?![a-z0-9])`, 'i');
      if (regex.test(lower)) {
        found[category].push(skill);
      }
    }
  }
  const all = Object.values(found).flat();
  return { by_category: found, all, count: all.length };
}

function extractExperience(text) {
  const years = [];
  // Korean patterns: 3년, 5년 이상, 경력 3년
  const krPatterns = [
    /경력\s*[:：]?\s*(\d+)\s*년/g,
    /(\d+)\s*년\s*(?:이상|경력|차|~)/g,
    /(\d+)\s*년\s*(\d+)\s*개월/g,
  ];
  // English patterns
  const enPatterns = [
    /(\d+)\+?\s*years?\s*(?:of\s*)?(?:experience|exp)/gi,
    /(\d+)\s*-\s*(\d+)\s*years?\s*(?:of\s*)?(?:experience|exp)/gi,
  ];

  for (const p of krPatterns) {
    let m;
    while ((m = p.exec(text)) !== null) {
      const yr = parseInt(m[1]);
      if (!isNaN(yr)) years.push(yr);
    }
  }
  for (const p of enPatterns) {
    let m;
    while ((m = p.exec(text)) !== null) {
      const yr = parseInt(m[1]);
      if (!isNaN(yr)) years.push(yr);
    }
  }

  const totalYears = years.length > 0 ? Math.max(...years) : null;

  // Extract job titles / positions
  const positions = [];
  const titlePatterns = [
    /(?:직책|직위|포지션|Position|Title)\s*[:：]\s*([^\n,]+)/gi,
    /(?:^|\n)\s*[-•]\s*([A-Z][a-zA-Z\s]+(?:Engineer|Developer|Manager|Lead|Architect|Designer|Analyst|Scientist|Consultant|Director|VP|CTO|CEO)[^\n]*)/g,
    /(?:^|\n)\s*([가-힣]+\s*(?:개발자|엔지니어|매니저|리더|팀장|부장|과장|대리|사원)[^\n]*)/g,
  ];
  for (const p of titlePatterns) {
    let m;
    while ((m = p.exec(text)) !== null) {
      const title = m[1].trim();
      if (title.length > 2 && title.length < 60 && !positions.includes(title)) {
        positions.push(title);
      }
    }
  }

  // Extract companies
  const companies = [];
  const companyPatterns = [
    /(?:회사명?|Company|Employer|Organization)\s*[:：]\s*([^\n,]+)/gi,
    /(?:주식회사|㈜|(?:[A-Z][a-zA-Z0-9]+(?:\s+[A-Z][a-zA-Z0-9]+)*)\s+(?:Inc\.|Corp\.|LLC|Ltd\.|Co\.))/g,
  ];
  for (const p of companyPatterns) {
    let m;
    while ((m = p.exec(text)) !== null) {
      const co = m[1] ? m[1].trim() : m[0].trim();
      if (co.length > 1 && co.length < 60 && !companies.includes(co)) {
        companies.push(co);
      }
    }
  }

  let level = 'unknown';
  if (totalYears !== null) {
    if (totalYears <= 2) level = 'entry';
    else if (totalYears <= 5) level = 'mid';
    else if (totalYears <= 9) level = 'senior';
    else level = 'principal';
  } else {
    const lower = text.toLowerCase();
    for (const [lvl, data] of Object.entries(EXPERIENCE_LEVELS)) {
      if (data.labels.some(l => lower.includes(l.toLowerCase()))) {
        level = lvl;
        break;
      }
    }
  }

  return { total_years: totalYears, level, positions: positions.slice(0, 5), companies: companies.slice(0, 10) };
}

function extractEducation(text) {
  const education = [];

  // Korean education patterns
  const krEduPattern = /([가-힣A-Za-z0-9\s]+(?:대학교?|대학원|학교|고등학교))[^\n]*\n?[^\n]*(?:박사|석사|학사|전문학사|졸업|수료|재학)?/g;
  let m;
  while ((m = krEduPattern.exec(text)) !== null) {
    const institution = m[1].trim();
    if (institution.length > 2 && institution.length < 60) {
      let degree = 'Unknown';
      for (const [kr, en] of Object.entries(KOREAN_DEGREE_MAP)) {
        if (m[0].includes(kr)) { degree = en; break; }
      }
      education.push({ institution, degree, raw: m[0].trim().substring(0, 100) });
    }
  }

  // English education patterns
  const enEduPattern = /([A-Z][a-zA-Z\s]+(?:University|College|Institute|School|Academy))[^\n]*(?:\n[^\n]*)?/g;
  while ((m = enEduPattern.exec(text)) !== null) {
    const institution = m[1].trim();
    if (institution.length > 3 && institution.length < 80) {
      let degree = 'Unknown';
      const lower = m[0].toLowerCase();
      for (const [key, val] of Object.entries(ENGLISH_DEGREE_MAP)) {
        if (lower.includes(key)) { degree = val; break; }
      }
      education.push({ institution, degree, raw: m[0].trim().substring(0, 100) });
    }
  }

  return education.slice(0, 5);
}

function extractContact(text) {
  const contact = {};
  const emailMatch = text.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/);
  if (emailMatch) contact.email = emailMatch[0];

  const phoneMatch = text.match(/(?:01[0-9][-.\s]?\d{3,4}[-.\s]?\d{4}|\+?82[-.\s]?1[0-9][-.\s]?\d{3,4}[-.\s]?\d{4}|\+?[1-9]\d{0,2}[-.\s]?\(?\d{3}\)?[-.\s]?\d{3,4}[-.\s]?\d{4})/);
  if (phoneMatch) contact.phone = phoneMatch[0].replace(/\s+/g, '');

  const githubMatch = text.match(/github\.com\/([a-zA-Z0-9\-]+)/i);
  if (githubMatch) contact.github = `https://github.com/${githubMatch[1]}`;

  const linkedinMatch = text.match(/linkedin\.com\/in\/([a-zA-Z0-9\-]+)/i);
  if (linkedinMatch) contact.linkedin = `https://linkedin.com/in/${linkedinMatch[1]}`;

  // Korean name: 2-4 Korean characters at start of line
  const nameMatch = text.match(/^([가-힣]{2,4})\s*(?:\n|$)/m);
  if (nameMatch) contact.name = nameMatch[1];

  // English name
  if (!contact.name) {
    const enNameMatch = text.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*(?:\n|$)/m);
    if (enNameMatch) contact.name = enNameMatch[1];
  }

  return contact;
}

function extractLanguages(text) {
  const langs = [];
  const patterns = [
    /(?:영어|English)\s*[:：]?\s*(원어민|유창|고급|중급|초급|Native|Fluent|Advanced|Intermediate|Basic|TOEIC\s*\d+|IELTS\s*[\d.]+|TOEFL\s*\d+)?/gi,
    /(?:일본어|Japanese)\s*[:：]?\s*(원어민|유창|고급|중급|초급|Native|Fluent|Advanced|Intermediate|Basic|JLPT\s*N?\d)?/gi,
    /(?:중국어|Chinese)\s*[:：]?\s*(원어민|유창|고급|중급|초급|Native|Fluent|Advanced|Intermediate|Basic|HSK\s*\d)?/gi,
    /(?:한국어|Korean)\s*[:：]?\s*(원어민|유창|고급|중급|초급|Native|Fluent|Advanced|Intermediate|Basic|TOPIK\s*\d)?/gi,
  ];
  for (const p of patterns) {
    let m;
    while ((m = p.exec(text)) !== null) {
      const lang = m[0].trim();
      if (lang) langs.push({ language: lang.split(/[:：\s]/)[0], proficiency: m[1] || 'mentioned' });
    }
  }
  return langs;
}

function parseResume(text) {
  if (!text || typeof text !== 'string') throw new Error('text is required');
  const trimmed = text.trim();
  if (trimmed.length < 10) throw new Error('text too short');

  const skills = extractSkills(trimmed);
  const experience = extractExperience(trimmed);
  const education = extractEducation(trimmed);
  const contact = extractContact(trimmed);
  const languages = extractLanguages(trimmed);

  // Detect language of resume
  const krCharCount = (trimmed.match(/[가-힣]/g) || []).length;
  const resumeLanguage = krCharCount > 20 ? 'ko' : 'en';

  // Summary stats
  const wordCount = trimmed.split(/\s+/).length;

  return {
    contact,
    experience,
    education,
    skills,
    languages,
    meta: {
      resume_language: resumeLanguage,
      word_count: wordCount,
      char_count: trimmed.length,
      parsed_at: new Date().toISOString(),
    },
  };
}

function parseJobDescription(text) {
  if (!text || typeof text !== 'string') throw new Error('text is required');
  const trimmed = text.trim();
  if (trimmed.length < 10) throw new Error('text too short');

  const skills = extractSkills(trimmed);

  // Extract required vs preferred
  const requiredSection = extractSection(trimmed, ['자격요건', '필수', 'required', 'requirements', 'must have', 'qualifications']);
  const preferredSection = extractSection(trimmed, ['우대사항', '우대', 'preferred', 'nice to have', 'bonus', 'plus']);
  const responsibilitiesSection = extractSection(trimmed, ['주요업무', '담당업무', '업무내용', 'responsibilities', 'duties', 'what you will do']);

  const requiredSkills = requiredSection ? extractSkills(requiredSection).all : [];
  const preferredSkills = preferredSection ? extractSkills(preferredSection).all.filter(s => !requiredSkills.includes(s)) : [];

  // Extract experience requirement
  const expReq = { min_years: null, max_years: null, level: null };
  const expPatterns = [
    /경력\s*(\d+)\s*년?\s*(?:~|-)\s*(\d+)\s*년/,
    /(\d+)\s*년\s*이상.*?경력/,
    /경력\s*(\d+)\s*년\s*이상/,
    /(\d+)\+?\s*years?\s*of\s*experience/i,
    /(\d+)\s*-\s*(\d+)\s*years?\s*(?:of\s*)?experience/i,
  ];
  for (const p of expPatterns) {
    const m = trimmed.match(p);
    if (m) {
      expReq.min_years = parseInt(m[1]);
      if (m[2]) expReq.max_years = parseInt(m[2]);
      break;
    }
  }
  if (expReq.min_years !== null) {
    if (expReq.min_years <= 2) expReq.level = 'entry';
    else if (expReq.min_years <= 5) expReq.level = 'mid';
    else if (expReq.min_years <= 9) expReq.level = 'senior';
    else expReq.level = 'principal';
  }

  // Extract title/position
  const titlePatterns = [
    /(?:채용\s*포지션|포지션|직무|Position|Role|Job Title)\s*[:：]\s*([^\n]+)/i,
    /(?:^|\n)\s*#+\s*([^\n]+(?:Engineer|Developer|Manager|Designer|Analyst|Lead|Architect)[^\n]*)/,
    /(?:^|\n)\s*([가-힣]+\s*(?:개발자|엔지니어|매니저|디자이너|분석가|팀장)[^\n]*)/,
  ];
  let position = null;
  for (const p of titlePatterns) {
    const m = trimmed.match(p);
    if (m) { position = m[1].trim(); break; }
  }

  // Company name
  const companyPatterns = [
    /(?:회사명?|Company|Employer|About\s+us)\s*[:：]\s*([^\n]+)/i,
    /(?:주식회사|㈜)\s*([가-힣A-Za-z0-9\s]+)/,
  ];
  let company = null;
  for (const p of companyPatterns) {
    const m = trimmed.match(p);
    if (m) { company = (m[1] || m[0]).trim(); break; }
  }

  return {
    position,
    company,
    required_skills: requiredSkills,
    preferred_skills: preferredSkills,
    all_skills: skills,
    experience_requirement: expReq,
    sections: {
      responsibilities: responsibilitiesSection ? responsibilitiesSection.substring(0, 500) : null,
      requirements: requiredSection ? requiredSection.substring(0, 500) : null,
      preferred: preferredSection ? preferredSection.substring(0, 300) : null,
    },
    meta: {
      word_count: trimmed.split(/\s+/).length,
      parsed_at: new Date().toISOString(),
    },
  };
}

function extractSection(text, headings) {
  for (const heading of headings) {
    const regex = new RegExp(`(?:^|\\n)\\s*(?:#+\\s*)?${heading}[^\\n]*\\n([\\s\\S]*?)(?=\\n\\s*(?:#+|[가-힣]+[\\s\\S]{0,5}[:：]|[A-Z][a-zA-Z\\s]{3,}[:：])|$)`, 'i');
    const m = text.match(regex);
    if (m) return m[1].trim();
  }
  return null;
}

function computeMatchScore(resumeData, jdData) {
  const scores = {};

  // 1. Skills match
  const resumeSkills = new Set(resumeData.skills.all.map(s => s.toLowerCase()));
  const jdRequired = jdData.required_skills.map(s => s.toLowerCase());
  const jdPreferred = jdData.preferred_skills.map(s => s.toLowerCase());
  const jdAll = jdData.all_skills.all.map(s => s.toLowerCase());

  const matchedRequired = jdRequired.filter(s => resumeSkills.has(s));
  const matchedPreferred = jdPreferred.filter(s => resumeSkills.has(s));
  const matchedAll = jdAll.filter(s => resumeSkills.has(s));

  const requiredScore = jdRequired.length > 0 ? matchedRequired.length / jdRequired.length : (jdAll.length > 0 ? matchedAll.length / jdAll.length : 0.5);
  const preferredScore = jdPreferred.length > 0 ? matchedPreferred.length / jdPreferred.length : 0;

  scores.skills = Math.round((requiredScore * 0.7 + preferredScore * 0.3) * 100);

  // 2. Experience match
  const resumeYears = resumeData.experience.total_years;
  const jdMinYears = jdData.experience_requirement.min_years;
  const jdMaxYears = jdData.experience_requirement.max_years;

  let expScore = 0.5; // neutral if no info
  if (resumeYears !== null && jdMinYears !== null) {
    if (resumeYears >= jdMinYears) {
      if (jdMaxYears && resumeYears > jdMaxYears * 1.5) {
        expScore = 0.7; // overqualified
      } else {
        expScore = 1.0;
      }
    } else {
      expScore = Math.max(0, resumeYears / jdMinYears);
    }
  } else if (resumeData.experience.level !== 'unknown' && jdData.experience_requirement.level) {
    const levels = ['entry', 'mid', 'senior', 'principal'];
    const rIdx = levels.indexOf(resumeData.experience.level);
    const jIdx = levels.indexOf(jdData.experience_requirement.level);
    if (rIdx >= jIdx) expScore = 1.0;
    else expScore = Math.max(0, 1 - (jIdx - rIdx) * 0.25);
  }
  scores.experience = Math.round(expScore * 100);

  // 3. Education (basic: presence of degree)
  let eduScore = resumeData.education.length > 0 ? 70 : 40;
  if (resumeData.education.some(e => ['PhD', 'Master'].includes(e.degree))) eduScore = 90;
  else if (resumeData.education.some(e => e.degree === 'Bachelor')) eduScore = 75;
  scores.education = eduScore;

  // 4. Overall weighted score
  const weights = { skills: 0.55, experience: 0.35, education: 0.10 };
  const overall = Math.round(
    scores.skills * weights.skills +
    scores.experience * weights.experience +
    scores.education * weights.education
  );

  // Recommendation
  let recommendation;
  if (overall >= 80) recommendation = 'strong_match';
  else if (overall >= 65) recommendation = 'good_match';
  else if (overall >= 50) recommendation = 'partial_match';
  else recommendation = 'weak_match';

  return {
    overall,
    breakdown: scores,
    matched_skills: {
      required: matchedRequired,
      preferred: matchedPreferred,
      missing_required: jdRequired.filter(s => !resumeSkills.has(s)),
    },
    recommendation,
    weights,
  };
}

function normalizeExperience(text) {
  if (!text || typeof text !== 'string') throw new Error('text is required');

  const entries = [];
  // Split by common delimiters: lines starting with bullet, dash, or year ranges
  const blocks = text.split(/\n{2,}|(?=\n\s*[-•*]\s)|(?=\n\s*\d{4})/);

  for (const block of blocks) {
    const trimmed = block.trim();
    if (trimmed.length < 5) continue;

    // Try to extract date range
    const datePatterns = [
      /(\d{4})[.\-/년]?\s*(\d{1,2})?[월]?\s*(?:~|-|–|~현재|~재직|\s*to\s*)\s*(\d{4}|현재|재직|present|current)?[.\-/년]?\s*(\d{1,2})?/i,
    ];
    let startDate = null, endDate = null, isCurrent = false;
    for (const p of datePatterns) {
      const m = trimmed.match(p);
      if (m) {
        startDate = m[2] ? `${m[1]}-${m[2].padStart(2, '0')}` : m[1];
        const endRaw = m[3] ? m[3].toLowerCase() : '';
        if (['현재', '재직', 'present', 'current'].includes(endRaw)) {
          isCurrent = true;
          endDate = null;
        } else if (m[3]) {
          endDate = m[4] ? `${m[3]}-${m[4].padStart(2, '0')}` : m[3];
        }
        break;
      }
    }

    // Duration in months
    let durationMonths = null;
    if (startDate && (endDate || isCurrent)) {
      const start = new Date(startDate.includes('-') ? startDate + '-01' : startDate + '-01-01');
      const end = isCurrent ? new Date() : new Date(endDate.includes('-') ? endDate + '-01' : endDate + '-01-01');
      if (!isNaN(start) && !isNaN(end)) {
        durationMonths = Math.max(0, Math.round((end - start) / (1000 * 60 * 60 * 24 * 30)));
      }
    }

    const skills = extractSkills(trimmed);
    const companyMatch = trimmed.match(/(?:^|\n)\s*([가-힣A-Za-z][가-힣A-Za-z0-9\s,]+(?:주식회사|Inc\.|Corp\.|LLC|Ltd\.|Co\.)?)/) ||
                         trimmed.match(/(?:회사|Company)\s*[:：]\s*([^\n]+)/);

    entries.push({
      raw: trimmed.substring(0, 200),
      start_date: startDate,
      end_date: endDate,
      is_current: isCurrent,
      duration_months: durationMonths,
      skills_mentioned: skills.all,
      company_hint: companyMatch ? companyMatch[1].trim() : null,
    });
  }

  return {
    entries: entries.filter(e => e.start_date || e.skills_mentioned.length > 0),
    total_entries: entries.length,
    normalized_at: new Date().toISOString(),
  };
}

// ─── Error Helper ───────────────────────────────────────────

function apiError(c, status, code, message) {
  return c.json({ error: { code, message } }, status);
}

// ─── Info / Health ──────────────────────────────────────────

app.get('/', (c) => {
  return c.json({
    name: 'Resume & JD Parser',
    service: 'resume-parser',
    version: '1.0.0',
    description: '이력서/채용공고 텍스트에서 스킬, 경력, 학력 등 구조화 데이터 추출 + 매칭 점수 산출',
    tier: 'S',
    price_usd: 12.99,
    features: [
      '한국어 이력서 포맷 특화 지원 (국문이력서, 경력기술서)',
      '스킬 자동 추출 및 카테고리 분류',
      '경력/학력 구조화',
      '이력서-채용공고 매칭 점수 산출',
    ],
    endpoints: {
      health: 'GET /resume-parser/health',
      mcp: 'POST /resume-parser/mcp (JSON-RPC 2.0)',
      parse_resume: 'POST /resume-parser/api/v1/parse_resume',
      parse_job_description: 'POST /resume-parser/api/v1/parse_job_description',
      match_score: 'POST /resume-parser/api/v1/match_score',
      extract_skills: 'POST /resume-parser/api/v1/extract_skills',
      normalize_experience: 'POST /resume-parser/api/v1/normalize_experience',
    },
    request_format: { body: { text: 'string (required)' } },
  });
});

app.get('/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'resume-parser-worker',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// ─── API v1 Routes ──────────────────────────────────────────

app.post('/api/v1/parse_resume', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { text } = body;
    if (!text) return apiError(c, 400, 'MISSING_TEXT', 'text field is required');
    const result = parseResume(text);
    return c.json({ success: true, data: result });
  } catch (err) {
    return apiError(c, 422, 'PARSE_ERROR', err.message);
  }
});

app.get('/api/v1/parse_resume', (c) => {
  return c.json({
    method: 'POST',
    description: '이력서 텍스트 파싱',
    body: { text: 'string — 이력서 전체 텍스트' },
    response: { contact: {}, experience: {}, education: [], skills: {}, languages: [], meta: {} },
  });
});

app.post('/api/v1/parse_job_description', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { text } = body;
    if (!text) return apiError(c, 400, 'MISSING_TEXT', 'text field is required');
    const result = parseJobDescription(text);
    return c.json({ success: true, data: result });
  } catch (err) {
    return apiError(c, 422, 'PARSE_ERROR', err.message);
  }
});

app.get('/api/v1/parse_job_description', (c) => {
  return c.json({
    method: 'POST',
    description: '채용공고 텍스트 파싱',
    body: { text: 'string — 채용공고 전체 텍스트' },
    response: { position: null, company: null, required_skills: [], preferred_skills: [], all_skills: {}, experience_requirement: {}, sections: {}, meta: {} },
  });
});

app.post('/api/v1/match_score', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { resume_text, jd_text, resume_parsed, jd_parsed } = body;

    let resumeData, jdData;

    if (resume_parsed && jd_parsed) {
      resumeData = resume_parsed;
      jdData = jd_parsed;
    } else if (resume_text && jd_text) {
      resumeData = parseResume(resume_text);
      jdData = parseJobDescription(jd_text);
    } else {
      return apiError(c, 400, 'MISSING_INPUT', 'Provide either (resume_text + jd_text) or (resume_parsed + jd_parsed)');
    }

    const score = computeMatchScore(resumeData, jdData);
    return c.json({ success: true, data: score });
  } catch (err) {
    return apiError(c, 422, 'MATCH_ERROR', err.message);
  }
});

app.get('/api/v1/match_score', (c) => {
  return c.json({
    method: 'POST',
    description: '이력서-채용공고 매칭 점수 산출',
    body: {
      option_a: { resume_text: 'string', jd_text: 'string' },
      option_b: { resume_parsed: 'object (from parse_resume)', jd_parsed: 'object (from parse_job_description)' },
    },
    response: { overall: 0, breakdown: {}, matched_skills: {}, recommendation: 'string', weights: {} },
  });
});

app.post('/api/v1/extract_skills', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { text } = body;
    if (!text) return apiError(c, 400, 'MISSING_TEXT', 'text field is required');
    const result = extractSkills(text);
    return c.json({ success: true, data: result });
  } catch (err) {
    return apiError(c, 422, 'EXTRACT_ERROR', err.message);
  }
});

app.get('/api/v1/extract_skills', (c) => {
  return c.json({
    method: 'POST',
    description: '텍스트에서 기술 스택 추출',
    body: { text: 'string — 분석할 텍스트' },
    response: { by_category: {}, all: [], count: 0 },
  });
});

app.post('/api/v1/normalize_experience', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { text } = body;
    if (!text) return apiError(c, 400, 'MISSING_TEXT', 'text field is required');
    const result = normalizeExperience(text);
    return c.json({ success: true, data: result });
  } catch (err) {
    return apiError(c, 422, 'NORMALIZE_ERROR', err.message);
  }
});

app.get('/api/v1/normalize_experience', (c) => {
  return c.json({
    method: 'POST',
    description: '경력 기술서 정규화',
    body: { text: 'string — 경력 기술 텍스트' },
    response: { entries: [], total_entries: 0, normalized_at: 'ISO8601' },
  });
});

// ─── MCP Endpoint (JSON-RPC 2.0) ───────────────────────────

const MCP_SERVER_INFO = {
  name: 'resume-parser-api',
  version: '1.0.0',
};

const MCP_TOOLS = [
  {
    name: 'parse_resume',
    description: '이력서 텍스트를 파싱하여 연락처, 경력, 학력, 기술스택 등 구조화된 데이터를 반환합니다. 한국어/영어 이력서 모두 지원.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '이력서 전체 텍스트 (국문/영문 모두 지원)' },
      },
      required: ['text'],
    },
  },
  {
    name: 'parse_job_description',
    description: '채용공고 텍스트를 파싱하여 필요 스킬, 경력 요건, 업무 내용 등을 구조화합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '채용공고 전체 텍스트' },
      },
      required: ['text'],
    },
  },
  {
    name: 'match_score',
    description: '이력서와 채용공고를 비교하여 매칭 점수(0-100)와 세부 분석을 반환합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        resume_text: { type: 'string', description: '이력서 텍스트' },
        jd_text: { type: 'string', description: '채용공고 텍스트' },
        resume_parsed: { type: 'object', description: 'parse_resume 결과 (resume_text 대신 사용 가능)' },
        jd_parsed: { type: 'object', description: 'parse_job_description 결과 (jd_text 대신 사용 가능)' },
      },
    },
  },
  {
    name: 'extract_skills',
    description: '텍스트에서 기술 스택을 추출하고 카테고리별로 분류합니다 (언어, 프레임워크, DB, 클라우드, DevOps, AI/ML 등).',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '분석할 텍스트' },
      },
      required: ['text'],
    },
  },
  {
    name: 'normalize_experience',
    description: '경력 기술서 텍스트를 정규화하여 기간, 회사, 기술스택을 구조화된 항목으로 변환합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '경력 기술 텍스트' },
      },
      required: ['text'],
    },
  },
];

async function handleMcpToolCall(toolName, args) {
  switch (toolName) {
    case 'parse_resume': {
      const result = parseResume(args.text);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
    case 'parse_job_description': {
      const result = parseJobDescription(args.text);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
    case 'match_score': {
      let resumeData, jdData;
      if (args.resume_parsed && args.jd_parsed) {
        resumeData = args.resume_parsed;
        jdData = args.jd_parsed;
      } else if (args.resume_text && args.jd_text) {
        resumeData = parseResume(args.resume_text);
        jdData = parseJobDescription(args.jd_text);
      } else {
        throw new Error('resume_text + jd_text 또는 resume_parsed + jd_parsed 중 하나를 제공하세요');
      }
      const result = computeMatchScore(resumeData, jdData);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
    case 'extract_skills': {
      const result = extractSkills(args.text);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
    case 'normalize_experience': {
      const result = normalizeExperience(args.text);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}

app.post('/mcp', async (c) => {
  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } }, 400);
  }

  const { method, id, params } = body;

  if (!method) {
    return c.json({ jsonrpc: '2.0', id: id ?? null, error: { code: -32600, message: 'Invalid Request: method is required' } }, 400);
  }

  switch (method) {
    case 'initialize':
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: { listChanged: false } },
          serverInfo: MCP_SERVER_INFO,
        },
      });

    case 'notifications/initialized':
      return c.json({ jsonrpc: '2.0', id, result: {} });

    case 'ping':
      return c.json({ jsonrpc: '2.0', id, result: {} });

    case 'tools/list':
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      });

    case 'tools/call': {
      if (!params?.name) {
        return c.json({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid params: tool name is required' } }, 400);
      }
      try {
        const result = await handleMcpToolCall(params.name, params.arguments || {});
        return c.json({ jsonrpc: '2.0', id, result });
      } catch (err) {
        return c.json({
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: err.message },
        });
      }
    }

    default:
      return c.json({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
  }
});

export default app;
