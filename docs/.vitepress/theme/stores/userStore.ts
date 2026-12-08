import { reactive, computed, ref } from 'vue'
import { cloudSync, cloudSyncState, DEFAULT_CLOUD_URL } from './cloudSync'
import { INITIAL_REAL_USERS, INITIAL_REAL_FILES, INITIAL_REAL_SUBMISSIONS, INITIAL_REAL_QUIZZES, INITIAL_REAL_PROGRESS } from './prepaStudentSubmissionsData'
import { OFFICIAL_CONSIGNES_SIGNATURES } from './officialConsignesData'

export interface User {
  id: string
  firstName: string
  lastName: string
  email: string
  role: 'student' | 'admin'
  registeredAt: string
  status?: 'active' | 'archived'
  password?: string
  passwordHash?: string
  passwordSet?: boolean
  recoveryCode?: string
}

export interface QuizAnswer {
  questionId: string
  questionText: string
  type: 'qcm' | 'open'
  userAnswer: string | number
  correctAnswer?: string | number
  isCorrect?: boolean
  points: number
  maxPoints: number
  explanation?: string
  openFeedback?: string
}

export interface QuizAttempt {
  id: string
  userId?: string
  userName?: string
  userEmail: string
  moduleId: string
  moduleTitle: string
  score: number
  totalPoints: number
  percentage: number
  answers?: QuizAnswer[]
  submittedAt: string
  evaluationType?: 'diagnostic' | 'formative'
}

export interface Submission {
  id: string
  userId?: string
  userName?: string
  userEmail: string
  exerciseId: string
  exerciseTitle: string
  answer: string
  submittedAt: string
}

export interface AiCriterion {
  name: string
  weightPct: number // 15, 25, 20, 20, 15, 5
  level: number // 0, 1, 2, 3, 4
  levelLabel: string // "Niveau 4 – Maîtrise excellente", etc.
  score: number
  maxScore: number
  comment: string
}

export interface AiCorrection {
  status: 'analyzed' | 'pending' | 'error'
  suggestedScore: number // Note finale sur 20
  maxScore: number // 20
  totalPoints100: number // Note brute sur 100
  criteriaTable: AiCriterion[]
  summary: string // Synthèse générale
  strengths: string[] // Points forts
  improvements: string[] // Axes d'amélioration
  nextSteps: string[] // Priorités de progression
  detailedFeedback?: string
  correctedAt: string
  modelUsed: string
}

export interface TeacherGrade {
  score: number
  maxScore: number
  feedback: string
  gradedAt: string
  status: 'graded' | 'pending'
}

export interface ExerciseTeacherFeedback {
  userEmail: string
  userName?: string
  exerciseId: string
  exerciseTitle?: string
  score?: number
  maxScore: number
  feedback: string
  gradedAt: string
  status: 'graded' | 'pending'
}

export interface SubmittedFile {
  id: string
  userId: string
  userName: string
  userEmail: string
  exerciseId: string
  exerciseTitle: string
  originalFileName: string
  formattedFileName: string // ex: DUPONT_Marc_Exercice-01_2026-09-22.xlsx
  fileType: string
  fileSize: number
  dataUrl?: string
  driveUrl?: string
  submittedAt: string
  driveSynced?: boolean
  aiCorrection?: AiCorrection
  teacherGrade?: TeacherGrade
}

const STORAGE_KEY_USERS = 'hech_prepa_users'
const STORAGE_KEY_CURRENT = 'hech_prepa_current_user'
const STORAGE_KEY_PROGRESS = 'hech_prepa_progress'
const STORAGE_KEY_SUBMISSIONS = 'hech_prepa_submissions'
const STORAGE_KEY_ADMIN_PIN = 'hech_prepa_admin_pin'
const STORAGE_KEY_ADMIN_ATTEMPTS = 'hech_prepa_admin_attempts'
const STORAGE_KEY_ADMIN_LOCKOUT = 'hech_prepa_admin_lockout'
const STORAGE_KEY_FILES = 'hech_prepa_files'
const STORAGE_KEY_WEBHOOK = 'hech_prepa_drive_webhook'
const STORAGE_KEY_QUIZZES = 'hech_prepa_quiz_attempts'
const STORAGE_KEY_PENDING_QUIZZES = 'hech_prepa_pending_quizzes'
const STORAGE_KEY_EXERCISE_FEEDBACKS = 'hech_prepa_exercise_feedbacks'
const STORAGE_KEY_DEADLINES = 'hech_prepa_deadlines_v1'
export const STORAGE_KEY_DELETED_USERS = 'hech_prepa_deleted_users'
export const STORAGE_KEY_EVALUATIONS = 'hech_prepa_evaluations'
const STORAGE_KEY_PENDING_SYNC = 'hech_prepa_pending_sync'

export const deadlinesTrigger = ref(0)

export interface EvaluationItemDefinition {
  id: string
  title: string
  shortTitle: string
  maxPoints: number
  weightPct: number
  category: 'quiz' | 'exercice' | 'final'
  semester: 'Q1' | 'Q2'
  googleDriveLink?: string
}

export function getAcademicMention(noteOutOf20: number): string {
  if (noteOutOf20 >= 18) return 'La plus grande distinction'
  if (noteOutOf20 >= 16) return 'Grande distinction'
  if (noteOutOf20 >= 14) return 'Distinction'
  if (noteOutOf20 >= 10) return 'Satisfaction (Réussite)'
  return 'Ajourné'
}

export function computeCourseTotals(items: { teacherScore: number; maxPoints: number }[]) {
  const totalScore = Math.round(items.reduce((acc, item) => acc + (Number(item.teacherScore) || 0), 0) * 10) / 10
  const totalMax = items.reduce((acc, item) => acc + (Number(item.maxPoints) || 0), 0) || 100
  const totalOutOf20 = Math.round(((totalScore / totalMax) * 20) * 10) / 10
  const percentage = Math.round((totalScore / totalMax) * 100)
  const isPassing = totalOutOf20 >= 10
  return {
    totalScore,
    totalMax,
    totalOutOf20,
    percentage,
    isPassing,
    mention: getAcademicMention(totalOutOf20)
  }
}

export interface QuizModuleDefinition {
  id: string
  title: string
  shortTitle: string
  maxPoints: number
  route?: string
}

export function normalizeQuizId(rawId: string): string {
  if (!rawId) return ''
  const s = rawId.toLowerCase().trim()
  if (s === 'quiz-00' || s === 'module-00' || s === '00-introduction') return 'quiz-00'
  if (s === 'quiz-01' || s === 'module-01' || s === '01-capteurs') return 'quiz-01'
  if (s === 'quiz-02' || s === 'module-02' || s === '02-importation-logiciels') return 'quiz-02'
  if (s === 'quiz-03' || s === 'module-03' || s === '03-excel-structuration') return 'quiz-03'
  if (s === 'quiz-04' || s === 'module-04' || s === '04-propres-outils-collecte') return 'quiz-04'
  if (s === 'quiz-05' || s === 'module-05' || s === '05-veille-recherche-scientifique') return 'quiz-05'
  if (s === 'quiz-06' || s === 'module-06' || s === '06-agents-ia-sport') return 'quiz-06'
  if (s === 'quiz-07' || s === 'module-07' || s === '07-mission-finale') return 'quiz-07'
  
  const digits = s.match(/\d+/)
  if (digits) {
    const num = parseInt(digits[0], 10)
    return `quiz-${num.toString().padStart(2, '0')}`
  }
  return s
}

export function isQuizMatch(idA: string, idB: string): boolean {
  if (!idA || !idB) return false
  if (idA.toLowerCase().trim() === idB.toLowerCase().trim()) return true
  return normalizeQuizId(idA) === normalizeQuizId(idB)
}

export const ALL_QUIZ_MODULES: QuizModuleDefinition[] = [
  { id: 'quiz-00', title: "Quiz 00 : Introduction & Révolution des données", shortTitle: "Quiz 00 (Intro)", maxPoints: 10, route: '/modules/00-introduction' },
  { id: 'quiz-01', title: "Quiz 01 : Capteurs & Données de terrain", shortTitle: "Quiz 01 (Capteurs)", maxPoints: 10, route: '/modules/01-capteurs' },
  { id: 'quiz-02', title: "Quiz 02 : Formats & Logiciels dédiés", shortTitle: "Quiz 02 (Logiciels)", maxPoints: 10, route: '/modules/02-importation-logiciels' },
  { id: 'quiz-04', title: "Quiz 04 : Tableaux de Bord & Outils de Suivi", shortTitle: "Quiz 04 (Outils)", maxPoints: 10, route: '/modules/04-propres-outils-collecte' },
  { id: 'quiz-05', title: "Quiz 05 : De la Donnée à la Décision", shortTitle: "Quiz 05 (Décision)", maxPoints: 10, route: '/modules/05-veille-recherche-scientifique' },
  { id: 'quiz-06', title: "Quiz 06 : Intelligence Artificielle & Agents", shortTitle: "Quiz 06 (IA)", maxPoints: 10, route: '/modules/06-agents-ia-sport' }
]

export const GOOGLE_DRIVE_EXERCISES_FOLDER_ID = '1fRbYhPZKrhIB6uzQJonDgNdrqUdiuLOt'
export const GOOGLE_DRIVE_EXERCISES_FOLDER_URL = 'https://drive.google.com/drive/folders/1fRbYhPZKrhIB6uzQJonDgNdrqUdiuLOt'
export const GOOGLE_DRIVE_STUDENT_UPLOADS_FOLDER_ID = '1p_8jFrooNUxUl5tlcMyhBGDbfskJfpZH'
export const GOOGLE_DRIVE_STUDENT_UPLOADS_FOLDER_URL = 'https://drive.google.com/drive/folders/1p_8jFrooNUxUl5tlcMyhBGDbfskJfpZH'

export interface ExerciseCompanionFile {
  name: string
  fileBase: string
  icon: string
  downloadName?: string
}

export interface ExerciseDocInfo {
  id: string
  docId: string
  fileBase: string
  title: string
  shortTitle: string
  description: string
  weightPct: number
  points: number
  category: 'exercice' | 'final'
  companionFiles?: ExerciseCompanionFile[]
}

export const EXERCISE_DOCS_DATA: Record<string, ExerciseDocInfo> = {
  'exercice-01': {
    id: 'exercice-01',
    docId: '1VoW7J4Yh-NfICyTeCALni0_bgQG0ITes',
    fileBase: 'Exercice-01.docx',
    title: 'Exercice 01 — Quel capteur choisir ?',
    shortTitle: 'Ex 01 (Capteurs)',
    description: "À partir de 10 études de cas professionnelles (football, sprint, rugby, CMJ basket, musculation, cyclisme, nutrition, variabilité cardiaque...), sélectionnez l'outil de mesure le plus pertinent pour recueillir la donnée utile, justifiez votre choix et indiquez les limites potentielles.",
    weightPct: 20,
    points: 20,
    semester: 'Q1',
    category: 'exercice'
  },
  'exercice-02a': {
    id: 'exercice-02a',
    docId: '',
    fileBase: 'Exercice-02a.docx',
    title: 'Exercice 02.a — Extraction Power Query & Monitoring Nutritionnel (Natation)',
    shortTitle: 'Ex 02.a (Power Query)',
    description: "Importer et nettoyer un export hebdomadaire de suivi nutritionnel d'une équipe de 8 nageurs de haut niveau avec l'outil Power Query d'Excel : typage des colonnes, calcul des ratios relatifs au poids corporel (g/kg/j), règles d'alertes conditionnelles et diagnostic décisionnel pour le staff d'entraînement (prévention RED-S, glycogène, hydratation).",
    weightPct: 15,
    points: 15,
    semester: 'Q1',
    category: 'exercice',
    companionFiles: [
      { name: 'Données brutes de nutrition (.xlsx)', fileBase: 'Exercice 02a - Donnees brutes nutrition natation.xlsx', icon: '🏊‍♂️', downloadName: 'Exercice-02a-Donnees-Brutes-Nutrition-Natation.xlsx' },
      { name: 'Consignes de l\'exercice (.docx)', fileBase: 'Exercice-02a.docx', icon: '📄', downloadName: 'Exercice-02a-Consignes.docx' },
      { name: 'Tutoriel pas-à-pas (.docx)', fileBase: 'Exercice-02a-Tutoriel.docx', icon: '📘', downloadName: 'Exercice-02a-Tutoriel.docx' }
    ]
  },
  'exercice-02': {
    id: 'exercice-02',
    docId: '1BjJKttNRbCntatiEF2yeM7G01dt0_aAq',
    fileBase: 'Exercice-02.docx',
    title: 'Exercice 02.b — Quel outil pour quelle situation ?',
    shortTitle: 'Ex 02.b (Logiciels)',
    description: "Pour chacun des 10 cas décisionnels proposés, identifiez les données requises, sélectionnez l'application spécialisée la plus adaptée (Nolio, WKO5, Kinovea, TrainingPeaks, Excel, Intervals.icu, MyJumpLab, MySprint...), proposez une alternative et justifiez les limites de votre choix.",
    weightPct: 15,
    points: 15,
    semester: 'Q1',
    category: 'exercice'
  },
  'exercice-03': {
    id: 'exercice-03',
    docId: '',
    fileBase: 'Exercice-03.docx',
    title: 'Exercice 03 — Power Query : Optimisation Poids-Puissance & Profilage Cycliste',
    shortTitle: 'Ex 03 (Power Query Cyclisme)',
    description: "À partir d'un export brut de 8 cyclistes professionnels, construisez une requête Power Query pour calculer les ratios W/kg (5s, 5min, FTP), les apports nutritionnels relatifs (g/kg/j) et catégoriser automatiquement les profils Grimpeur vs Sprinteur. Répondez ensuite aux 4 questions professionnelles d'arbitrage et de prescription d'entraînement pour le staff.",
    weightPct: 20,
    points: 20,
    semester: 'Q1',
    category: 'exercice',
    companionFiles: [
      { name: 'Données brutes cyclisme (.xlsx)', fileBase: 'Exercice 03 - Donnees brutes cyclisme Wkg.xlsx', icon: '🚴', downloadName: 'Exercice-03-Donnees-Brutes-Cyclisme-Wkg.xlsx' },
      { name: 'Consignes de l\'exercice (.docx)', fileBase: 'Exercice-03.docx', icon: '📄', downloadName: 'Exercice-03-Consignes.docx' },
      { name: 'Copie du résultat attendu (.xlsx)', fileBase: 'Exercice 03 - Production attendue.xlsx', icon: '📊', downloadName: 'Exercice-03-Production-Attendue.xlsx' }
    ]
  },
  'exercice-04': {
    id: 'exercice-04',
    docId: '142nATrt_U63k22rUvviCtAM-6lDGzwP7',
    fileBase: 'Exercice-04.docx',
    title: 'Exercice 04 — Concevoir ses propres outils numériques de suivi',
    shortTitle: 'Ex 04 (Outils Excel)',
    description: "Conception de 4 outils complets pour le préparateur physique : suivi de récupération (Hooper), quantification de charge interne smartphone (RPE), carnet numérique d'entraînement et batterie de tests physiques automatisée.",
    weightPct: 20,
    points: 20,
    semester: 'Q1',
    category: 'exercice',
    companionFiles: [
      { name: 'Consignes et questions de l\'exercice (.docx)', fileBase: 'Exercice-04.docx', icon: '📄', downloadName: 'Exercice-04-Consignes.docx' },
      { name: 'Données brutes de l\'exercice (.xlsx)', fileBase: 'Exercice 04 - Donnees brutes.xlsx', icon: '📈', downloadName: 'Exercice-04-Donnees-Brutes.xlsx' },
      { name: 'Modèle attendu - Outils de suivi (.xlsx)', fileBase: 'Exercice 04 - Production attendue.xlsx', icon: '📊', downloadName: 'Exercice-04-Production-Attendue.xlsx' }
    ]
  },
  'exercice-05': {
    id: 'exercice-05',
    docId: '1gZaNazzuep1Y965zZ9PJRTD13DGU1W5S',
    fileBase: 'Exercice-05.docx',
    title: 'Exercice 05 — De la donnée à la décision (analyse & ajustement)',
    shortTitle: 'Ex 05 (Décision)',
    description: "Étude du cas réel de Thomas : analyse des charges et de la fatigue, formulation de questions scientifiques, constitution d'un corpus sur NotebookLM, validation critique des sources et décision d'ajustement argumentée.",
    weightPct: 20,
    points: 20,
    semester: 'Q2',
    category: 'exercice',
    companionFiles: [
      { name: 'Données de suivi de Thomas (.xlsx)', fileBase: 'Exercice 05 - Donnees de suivi Thomas.xlsx', icon: '📈', downloadName: 'Exercice-05-Donnees-Suivi-Thomas.xlsx' }
    ]
  },
  'exercice-05b': {
    id: 'exercice-05b',
    docId: '',
    fileBase: 'Exercice-Notion.docx',
    title: 'Exercice 05.b — Notion : Espace de suivi athlète (Clara Martin)',
    shortTitle: 'Ex 05.b (Notion)',
    description: "Conception d'un espace Notion complet pour Clara Martin (Triathlon) : dossier individuel, base RPE/Hooper automatisée par formules, formulaire mobile de récolte, bases relationnelles (exercices, planification, tests) et page nutrition hebdomadaire.",
    weightPct: 20,
    points: 20,
    semester: 'Q2',
    category: 'exercice',
    companionFiles: [
      { name: 'Données brutes de l\'athlète (.xlsx)', fileBase: 'Exercice-Notion-Donnees-Brutes.xlsx', icon: '📊', downloadName: 'Exercice-Notion-Donnees-Brutes.xlsx' },
      { name: 'Consignes de l\'exercice (.docx)', fileBase: 'Exercice-Notion.docx', icon: '📄', downloadName: 'Exercice-Notion-Espace-Athlete.docx' },
      { name: 'Tutoriel pas-à-pas (.docx)', fileBase: 'Exercice-Notion-Tutoriel.docx', icon: '📘', downloadName: 'Tutoriel-Pas-a-Pas-Exercice-Notion.docx' }
    ]
  },
  'exercice-06': {
    id: 'exercice-06',
    docId: '1ln-MM2329wbYlZ9PnG9I173Yz7IGXqvn',
    fileBase: 'Exercice-06.docx',
    title: 'Exercice 06 — Créer une application et un agent IA pour le préparateur',
    shortTitle: 'Ex 06 (Application IA)',
    description: "Création guidée d'un prototype d'application et d'un agent IA d'assistance au staff avec Antigravity : distinction stricte Données → Analyse → Recommandation, intégration de calculs et tests de cohérence.",
    weightPct: 20,
    points: 20,
    semester: 'Q2',
    category: 'exercice'
  },
  'exercice-07': {
    id: 'exercice-07',
    docId: '16JPuDWgZtbV9iDg3gokRc8RzGM1iq5J-',
    fileBase: 'Exercice-07.docx',
    title: 'Exercice 07 — Mission finale : Modèle de lutte contre le surentraînement en football',
    shortTitle: 'Ex 07 (Anti-Surentraînement)',
    description: "Conception et implémentation d'un modèle décisionnel et algorithmique pour lutter contre le surentraînement dans une équipe de football (20 joueurs, 6 semaines) : croisement de télémétrie GPS, fréquence cardiaque, RPE de Foster, score Hooper et tests CMJ, cockpit décisionnel pour le staff et prototype mobile.",
    weightPct: 40,
    points: 40,
    semester: 'Q2',
    category: 'final',
    companionFiles: [
      { name: 'Données fictives de football (.xlsx)', fileBase: 'donnees_exercice_final_outils_informatiques.xlsx', icon: '⚽', downloadName: 'donnees_exercice_final_outils_informatiques.xlsx' },
      { name: 'Modèle attendu - Cockpit staff (.xlsx)', fileBase: 'Exercice 07 - Production attendue.xlsx', icon: '📊', downloadName: 'Exercice-07-Production-Attendue.xlsx' }
    ]
  }
}

export const OFFICIAL_EVALUATION_ITEMS: EvaluationItemDefinition[] = [
  { id: 'quiz', title: "Quiz de la plateforme (Moyenne des 6 quiz)", shortTitle: "Quiz (10%)", maxPoints: 10, weightPct: 10, category: 'quiz', semester: 'Q1' },
  { id: 'exercice-01', title: "Exercice 01 : Quel capteur choisir ? (10 situations)", shortTitle: "Ex 01 (Capteurs)", maxPoints: 20, weightPct: 20, category: 'exercice', semester: 'Q1', googleDriveLink: "https://docs.google.com/document/d/1VoW7J4Yh-NfICyTeCALni0_bgQG0ITes/preview" },
  { id: 'exercice-02a', title: "Exercice 02.a : Extraction Power Query & Nutrition (Natation)", shortTitle: "Ex 02.a (Power Query)", maxPoints: 15, weightPct: 15, category: 'exercice', semester: 'Q1' },
  { id: 'exercice-02', title: "Exercice 02.b : Quel outil pour quelle situation ? (10 cas)", shortTitle: "Ex 02.b (Logiciels)", maxPoints: 15, weightPct: 15, category: 'exercice', semester: 'Q1', googleDriveLink: "https://docs.google.com/document/d/1BjJKttNRbCntatiEF2yeM7G01dt0_aAq/preview" },
  { id: 'exercice-03', title: "Exercice 03 : Power Query - Poids-Puissance & Cyclisme", shortTitle: "Ex 03 (Power Query Cyclisme)", maxPoints: 20, weightPct: 20, category: 'exercice', semester: 'Q1' },
  { id: 'exercice-04', title: "Exercice 04 : Excel - Créer ses propres outils de suivi", shortTitle: "Ex 04 (Outils Excel)", maxPoints: 20, weightPct: 20, category: 'exercice', semester: 'Q1', googleDriveLink: "https://docs.google.com/document/d/142nATrt_U63k22rUvviCtAM-6lDGzwP7/preview" },
  { id: 'exercice-05', title: "Exercice 05 : De la donnée à la décision (analyse & ajustement)", shortTitle: "Ex 05 (Décision)", maxPoints: 20, weightPct: 20, category: 'exercice', semester: 'Q2', googleDriveLink: "https://docs.google.com/document/d/1gZaNazzuep1Y965zZ9PJRTD13DGU1W5S/preview" },
  { id: 'exercice-05b', title: "Exercice 05.b : Notion — Espace de suivi athlète (Clara Martin)", shortTitle: "Ex 05.b (Notion)", maxPoints: 20, weightPct: 20, category: 'exercice', semester: 'Q2' },
  { id: 'exercice-06', title: "Exercice 06 : Créer une application IA et un agent", shortTitle: "Ex 06 (Application IA)", maxPoints: 20, weightPct: 20, category: 'exercice', semester: 'Q2', googleDriveLink: "https://docs.google.com/document/d/1ln-MM2329wbYlZ9PnG9I173Yz7IGXqvn/preview" },
  { id: 'exercice-07', title: "Exercice 07 : Modèle de lutte contre le surentraînement en football", shortTitle: "Ex 07 (Anti-Surentraînement)", maxPoints: 40, weightPct: 40, category: 'final', semester: 'Q2', googleDriveLink: "https://docs.google.com/document/d/16JPuDWgZtbV9iDg3gokRc8RzGM1iq5J-/preview" }
]

export interface EvaluationRecord {
  userEmail: string
  quizScore?: number
  itemsScores?: Record<string, number>
  itemsFeedbacks?: Record<string, string>
  teacherFeedback?: string
  lastGradedAt?: string
}

export type AlarmLevel = 'none' | 'recent' | 'orange' | 'bordeaux' | 'red'

/**
 * Parse de manière robuste toute date d'échéance :
 * - Format FR / Européen : JJ/MM/AAAA, JJ/MM/AAAA HH:mm, JJ/MM/AAAA à HH:mm, JJ-MM-AAAA
 * - Format ISO : YYYY-MM-DD, YYYY-MM-DDTHH:mm, YYYY-MM-DD HH:mm
 */
export function parseDeadline(dtStr: string | undefined | null): Date | null {
  if (!dtStr || typeof dtStr !== 'string' || !dtStr.trim()) return null
  const clean = dtStr.trim()

  // 1. Format européen / belge : JJ/MM/AAAA ou JJ/MM/AA ou JJ-MM-AAAA
  const frMatch = clean.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})(?:(?:\s+|[T\s]+à\s+)(\d{1,2})(?::(\d{1,2}))?)?/)
  if (frMatch) {
    const day = parseInt(frMatch[1], 10)
    const month = parseInt(frMatch[2], 10) - 1
    let year = parseInt(frMatch[3], 10)
    if (year < 100) year += 2000
    const hours = frMatch[4] ? parseInt(frMatch[4], 10) : 23
    const minutes = frMatch[5] ? parseInt(frMatch[5], 10) : 59
    const d = new Date(year, month, day, hours, minutes, 0)
    if (!isNaN(d.getTime())) return d
  }

  // 2. Format standard ISO : YYYY-MM-DD ou YY-MM-DD ou YYYY-MM-DDTHH:mm
  const isoMatch = clean.match(/^(\d{2,4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[T\s]+(\d{1,2})(?::(\d{1,2}))?)?/)
  if (isoMatch) {
    let year = parseInt(isoMatch[1], 10)
    if (year < 100) year += 2000
    const month = parseInt(isoMatch[2], 10) - 1
    const day = parseInt(isoMatch[3], 10)
    const hours = isoMatch[4] ? parseInt(isoMatch[4], 10) : 23
    const minutes = isoMatch[5] ? parseInt(isoMatch[5], 10) : 59
    const d = new Date(year, month, day, hours, minutes, 0)
    if (!isNaN(d.getTime())) return d
  }

  // 3. Repli standard
  const fallback = new Date(clean.replace(' ', 'T'))
  return isNaN(fallback.getTime()) ? null : fallback
}

export function formatDeadlineDisplay(dtStr: any): string {
  if (!dtStr || typeof dtStr !== 'string' || !dtStr.trim()) return 'Non fixée'
  const d = parseDeadline(dtStr)
  if (!d) return String(dtStr)
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${day}/${month}/${year} à ${hours}h${minutes}`
}

export function getAlarmLevelInfo(daysOverdue: number): {
  level: AlarmLevel
  color: string
  bgColor: string
  borderColor: string
  label: string
  icon: string
  badgeText: string
} {
  if (isNaN(daysOverdue) || daysOverdue < 0) {
    return {
      level: 'none',
      color: '#10b981',
      bgColor: '#ecfdf5',
      borderColor: '#a7f3d0',
      label: 'Dans les délais',
      icon: '✅',
      badgeText: 'Dans les temps'
    }
  }
  if (daysOverdue < 7) {
    return {
      level: 'recent',
      color: '#eab308',
      bgColor: '#fefce8',
      borderColor: '#fef08a',
      label: 'Retard récent (< 1 semaine)',
      icon: '⏳',
      badgeText: `Retard (${daysOverdue} j)`
    }
  }
  if (daysOverdue < 14) {
    return {
      level: 'orange',
      color: '#ea580c',
      bgColor: '#fff7ed',
      borderColor: '#fdba74',
      label: 'Alarme Orange (> 1 semaine de retard)',
      icon: '🟠',
      badgeText: `🟠 Alarme Orange (+${Math.floor(daysOverdue / 7)} sem, ${daysOverdue} j)`
    }
  }
  if (daysOverdue < 30) {
    return {
      level: 'bordeaux',
      color: '#881337',
      bgColor: '#fff1f2',
      borderColor: '#fecdd3',
      label: 'Alarme Bordeaux (> 2 semaines de retard)',
      icon: '🍷',
      badgeText: `🍷 Alarme Bordeaux (+${Math.floor(daysOverdue / 7)} sem, ${daysOverdue} j)`
    }
  }
  return {
    level: 'red',
    color: '#dc2626',
    bgColor: '#fef2f2',
    borderColor: '#fca5a5',
    label: 'Alarme Rouge Critique (> 1 mois de retard)',
    icon: '🔴',
    badgeText: `🔴 Alarme Rouge (> 1 mois, ${daysOverdue} j)`
  }
}

// Nettoyage et désinfection des entrées utilisateurs (Anti-XSS & Anti-Injection)
export function sanitizeText(input: string, maxLength = 10000): string {
  if (!input || typeof input !== 'string') return ''
  let clean = input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<form\b[^<]*(?:(?!<\/form>)<[^<]*)*<\/form>/gi, '')
  clean = clean.replace(/\bon\w+\s*=\s*(['"]).*?\1/gi, '')
  clean = clean.replace(/\bon\w+\s*=\s*[^>\s]+/gi, '')
  clean = clean.replace(/(javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, 'blocked:')
  if (clean.length > maxLength) {
    clean = clean.substring(0, maxLength)
  }
  return clean.trim()
}

export function sanitizeEmail(email: string): string {
  if (!email || typeof email !== 'string') return ''
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-zA-Z0-9._%+-@]/g, '')
    .substring(0, 150)
}

export function sanitizeFileName(name: string): string {
  if (!name || typeof name !== 'string') return 'document.xlsx'
  return name
    .replace(/[\/\\\?\%\*\:\|\"\<\>\0]/g, '_')
    .replace(/\.\./g, '_')
    .trim()
    .substring(0, 120)
}

// Hachage SHA-256 natif synchrone
export function sha256Sync(ascii: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount))
  }
  const mathPow = Math.pow
  const maxWord = mathPow(2, 32)
  let lengthProperty = 'length'
  let i = 0, j = 0
  let result = ''
  const words: number[] = []
  const asciiBitLength = ascii.length * 8
  const hash: number[] = []
  const k: number[] = []
  let primeCounter = 0
  const isComposite: Record<number, boolean> = {}

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) {
        isComposite[i] = true
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0
    }
  }

  // Conversion exacte des octets ASCII en mots de 32 bits (FIPS 180-4 standard)
  for (i = 0; i < ascii.length; i++) {
    words[i >> 2] |= (ascii.charCodeAt(i) & 255) << (24 - (i % 4) * 8)
  }

  words[asciiBitLength >> 5] |= 0x80 << (24 - (asciiBitLength % 32))
  words[(((asciiBitLength + 64) >> 9) << 4) + 15] = asciiBitLength

  for (i = 0; i < words.length; i += 16) {
    const w = words.slice(i, i + 16)
    const oldHash = hash.slice(0)
    for (j = 0; j < 64; j++) {
      const w15 = w[j - 15], w2 = w[j - 2]
      const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)
      const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10)
      w[j] = j < 16 ? (w[j] | 0) : ((w[j - 16] + s0 + w[j - 7] + s1) | 0)

      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6])
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2])
      const s0_2 = rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22)
      const s1_2 = rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25)
      const temp1 = hash[7] + s1_2 + ch + k[j] + w[j]
      const temp2 = s0_2 + maj

      hash[7] = hash[6]
      hash[6] = hash[5]
      hash[5] = hash[4]
      hash[4] = (hash[3] + temp1) | 0
      hash[3] = hash[2]
      hash[2] = hash[1]
      hash[1] = hash[0]
      hash[0] = (temp1 + temp2) | 0
    }
    for (j = 0; j < 8; j++) {
      hash[j] = (hash[j] + oldHash[j]) | 0
    }
  }

  for (i = 0; i < 8; i++) {
    for (j = 3; j >= 0; j--) {
      const b = (hash[i] >> (j * 8)) & 255
      result += (b < 16 ? '0' : '') + b.toString(16)
    }
  }
  return result
}

const ADMIN_PIN_HASH = '546e8e7d7e5fa8e5a531213806ba7fa4067c4890ee40442649f4f64147b39deb'
const DEFAULT_STUDENT_PASS_HASH = '0a9b858a7ceba0d0c4a7c44de830fa72d6cc9b6ef8f582aa18d6baf2c5dc5a24'

export function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function verifyUserPassword(entered: string, user: User): boolean {
  const raw = (entered || '').trim()
  if (!raw) return false
  const clean = raw.toLowerCase().replace(/\s+/g, '')
  const rawHash = sha256Sync(raw)
  const cleanHash = sha256Sync(clean)

  if (user.passwordHash) {
    return constantTimeEqual(rawHash, user.passwordHash) || constantTimeEqual(cleanHash, user.passwordHash)
  }
  if (user.password) {
    const uPass = user.password.trim()
    const ok = uPass === raw || uPass.toLowerCase() === clean
    if (ok) {
      user.passwordHash = sha256Sync(uPass)
      delete user.password
    }
    return ok
  }
  if (!user.passwordSet) {
    return constantTimeEqual(cleanHash, DEFAULT_STUDENT_PASS_HASH)
  }
  return false
}

function normalizeName(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
}

export function normalizeTextForAi(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function formatFileName(lastName: string, firstName: string, exerciseTitle: string, originalName: string): string {
  const normLast = normalizeName(lastName).toUpperCase()
  const normFirst = normalizeName(firstName).charAt(0).toUpperCase() + normalizeName(firstName).slice(1).toLowerCase()
  const normEx = normalizeName(exerciseTitle).substring(0, 30)
  const ext = originalName.includes('.') ? originalName.split('.').pop() : 'xlsx'
  const dateStr = new Date().toISOString().substring(0, 10)
  return `${normLast}_${normFirst}_${normEx}_${dateStr}.${ext}`
}

function getStorage<T>(key: string, defaultValue: T): T {
  if (typeof window === 'undefined') return defaultValue
  try {
    const item = localStorage.getItem(key)
    return item ? JSON.parse(item) : defaultValue
  } catch {
    return defaultValue
  }
}

// ==========================================
// PERSISTENCE INDEXEDDB DES FICHIERS BINAIRES
// ==========================================
const DB_NAME = 'hech_prepa_platform_db'
const DB_VERSION = 1
const STORE_FILES = 'files'

function openFilesDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_FILES)) {
          db.createObjectStore(STORE_FILES, { keyPath: 'id' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function saveFileToIndexedDb(file: SubmittedFile): Promise<boolean> {
  if (typeof window === 'undefined') return false
  const db = await openFilesDb()
  if (!db) return false
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_FILES, 'readwrite')
      const store = tx.objectStore(STORE_FILES)
      store.put({
        id: file.id,
        userId: file.userId,
        userName: file.userName,
        userEmail: (file.userEmail || '').toLowerCase().trim(),
        exerciseId: file.exerciseId,
        exerciseTitle: file.exerciseTitle,
        originalFileName: file.originalFileName,
        formattedFileName: file.formattedFileName,
        fileType: file.fileType,
        fileSize: file.fileSize,
        dataUrl: file.dataUrl || '',
        extractedText: (file as any).extractedText || '',
        submittedAt: file.submittedAt,
        driveSynced: file.driveSynced,
        driveUrl: file.driveUrl,
        aiCorrection: file.aiCorrection,
        teacherGrade: file.teacherGrade,
        updatedAt: Date.now()
      })
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

export async function getFileFromIndexedDb(fileId: string): Promise<any | null> {
  if (typeof window === 'undefined') return null
  const db = await openFilesDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_FILES, 'readonly')
      const store = tx.objectStore(STORE_FILES)
      const req = store.get(fileId)
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function getAllFilesFromIndexedDb(): Promise<any[]> {
  if (typeof window === 'undefined') return []
  const db = await openFilesDb()
  if (!db) return []
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_FILES, 'readonly')
      const store = tx.objectStore(STORE_FILES)
      const req = store.getAll()
      req.onsuccess = () => resolve(req.result || [])
      req.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

function setStorage<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false
  try {
    if (key === STORAGE_KEY_FILES && Array.isArray(value)) {
      // Pour éviter QuotaExceededError dans localStorage (limite de 5 Mo), on n'écrit pas les dataUrls volumineux (>500 o) dans localStorage.
      // Le contenu binaire intégral est conservé en mémoire vive (state.submittedFiles) et persisté dans IndexedDB.
      const lightweightFiles = (value as any[]).map(f => {
        const copy = { ...f }
        if (copy.dataUrl && copy.dataUrl.length > 500) {
          copy.dataUrl = ''
        }
        return copy
      })
      localStorage.setItem(key, JSON.stringify(lightweightFiles))
      return true
    }
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (e: any) {
    if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
      console.warn(`[userStore] Quota localStorage dépassé pour la clé ${key}. Tentative de sauvegarde allégée.`)
      if (key === STORAGE_KEY_FILES && Array.isArray(value)) {
        try {
          const lightweightFiles = (value as any[]).map(f => {
            const copy = { ...f }
            delete copy.dataUrl
            return copy
          })
          localStorage.setItem(key, JSON.stringify(lightweightFiles))
          return true
        } catch {
          return false
        }
      }
    }
    console.error(`Erreur d'écriture dans localStorage pour la clé ${key}:`, e)
    return false
  }
}

interface PendingSyncItem {
  id: string
  type: 'quiz' | 'submission' | 'file' | 'user'
  payload: any
  createdAt: number
}

function enqueuePendingSync(type: PendingSyncItem['type'], payload: any): void {
  if (typeof window === 'undefined') return
  try {
    const queue = getStorage<PendingSyncItem[]>(STORAGE_KEY_PENDING_SYNC, [])
    const id = `${type}-${payload?.id || payload?.email || Date.now()}`
    const filtered = (Array.isArray(queue) ? queue : []).filter(q => q.id !== id)
    filtered.push({ id, type, payload, createdAt: Date.now() })
    localStorage.setItem(STORAGE_KEY_PENDING_SYNC, JSON.stringify(filtered.slice(-50)))
  } catch {}
}

// Données réelles des préparateurs physiques inscrits pour la classe 2026 (importées de prepaStudentSubmissionsData)
export { INITIAL_REAL_USERS }

const DEFAULT_USERS: User[] = INITIAL_REAL_USERS

/**
 * Recherche intelligente d'un étudiant par email, matricule, alias ou nom complet
 */
export function findUserByQuery(query: string, users: User[] = state.users): User | undefined {
  if (!query || typeof query !== 'string') return undefined
  const q = query.trim().toLowerCase()
  if (!q) return undefined

  // 1. Correspondance exacte par email
  let found = users.find(u => (u?.email || '').trim().toLowerCase() === q)
  if (found) return found

  // 2. Recherche par alias d'email enregistrés
  found = users.find(u => {
    if ((u as any)?.aliases && Array.isArray((u as any).aliases)) {
      return (u as any).aliases.some((a: string) => (a || '').trim().toLowerCase() === q)
    }
    return false
  })
  if (found) return found

  // 3. Email au format prenom.nom@... ou nom.prenom@... (avec tolérance orthographique)
  const emailPrefixMatch = q.match(/^([a-z0-9à-öø-ÿ\-]+)\.([a-z0-9à-öø-ÿ\-]+)@/)
  if (emailPrefixMatch) {
    const p1 = normalizeTextForAi(emailPrefixMatch[1]).replace(/ll/g, 'l')
    const p2 = normalizeTextForAi(emailPrefixMatch[2]).replace(/ll/g, 'l')
    found = users.find(u => {
      const fn = normalizeTextForAi(u.firstName || '').replace(/ll/g, 'l')
      const ln = normalizeTextForAi(u.lastName || '').replace(/ll/g, 'l')
      return (fn === p1 && ln === p2) || (fn === p2 && ln === p1)
    })
    if (found) return found
  }

  // 4. Matricule étudiant (ex: e161029 ou 161029)
  const matClean = q.replace(/^e/, '').replace(/@.*$/, '')
  if (matClean.length >= 5 && /^\d+$/.test(matClean)) {
    found = users.find(u => {
      const uEmail = (u?.email || '').toLowerCase()
      return uEmail.includes(matClean)
    })
    if (found) return found
  }

  // 5. Nom complet "Prénom Nom" ou "Nom Prénom" (avec tolérance orthographique ll -> l)
  const qNorm = normalizeTextForAi(q).replace(/ll/g, 'l')
  found = users.find(u => {
    const fn = normalizeTextForAi(u.firstName || '').replace(/ll/g, 'l')
    const ln = normalizeTextForAi(u.lastName || '').replace(/ll/g, 'l')
    return `${fn} ${ln}` === qNorm || `${ln} ${fn}` === qNorm
  })
  if (found) return found

  // 6. Tolérance : recherche par prénom seul ou nom seul si unique
  const qCleanWord = q.replace(/@.*$/, '').trim().replace(/ll/g, 'l')
  if (qCleanWord.length >= 3) {
    const matches = users.filter(u => {
      const fn = normalizeTextForAi(u.firstName || '').replace(/ll/g, 'l')
      const ln = normalizeTextForAi(u.lastName || '').replace(/ll/g, 'l')
      return fn === qCleanWord || ln === qCleanWord
    })
    if (matches.length === 1) return matches[0]
  }

  return undefined
}

const state = reactive({
  users: [] as User[],
  currentUser: null as User | null,
  progress: {} as Record<string, string[]>,
  submissions: [] as Submission[],
  submittedFiles: [] as SubmittedFile[],
  quizAttempts: [] as QuizAttempt[],
  exerciseFeedbacks: [] as ExerciseTeacherFeedback[],
  deadlines: {} as Record<string, any>,
  evaluations: {} as Record<string, any>,
  deletedUsers: [] as string[],
  adminPinHash: '546e8e7d7e5fa8e5a531213806ba7fa4067c4890ee40442649f4f64147b39deb', // nech2026
  driveWebhook: DEFAULT_CLOUD_URL
})

export interface ConceptCluster {
  id: string
  label: string
  keywords: string[]
}

export interface ExerciseRubricConfig {
  title: string
  expectedDeliverable: string
  conceptClusters: ConceptCluster[]
  coreTopics: string[]
  keySituations?: string[]
  requiresLimits: boolean
  minExpectedWords: number
}

export const EXERCISE_RUBRICS: Record<string, ExerciseRubricConfig> = {
  'exercice-01': {
    title: "Exercice 01 — Quel capteur choisir ?",
    expectedDeliverable: "10 études de cas professionnelles avec sélection de capteurs, justifications et limites de mesure.",
    conceptClusters: [
      { id: 'gps', label: 'GPS / GNSS Outdoor (Catapult, Statsports, WIMU)', keywords: ['gps', 'gnss', 'catapult', 'statsports', 'polar', 'wimu', 'apex', 'geolocalisation', 'openfield', '10hz', '15hz', '18hz'] },
      { id: 'imu', label: 'Accéléromètre / IMU inertiel (Rugby, chocs, orientation)', keywords: ['imu', 'accelerometre', 'inertiel', 'gyroscope', 'triaxial', 'choc', 'rugby'] },
      { id: 'cellules', label: 'Cellules photoélectriques (Sprint, vitesse Witty)', keywords: ['cellule', 'cellules', 'photoelectrique', 'witty', 'microgate', 'brower', 'chrono', 'photocelle', 'sprint'] },
      { id: 'vbt', label: 'VBT / Encodeur linéaire (Vitruve, vitesse de barre)', keywords: ['vbt', 'vitruve', 'lpt', 'encodeur', 'lineaire', 'transducteur', 'gymaware', 'speed4lifts', 'repone', 'musculation'] },
      { id: 'plateformes', label: 'Plateformes de force / CMJ (ForceDecks, Kistler)', keywords: ['plateforme', 'force', 'forcedecks', 'kistler', 'cmj', 'saut', 'detente', 'countermovement', 'squat jump'] },
      { id: 'puissance', label: 'Capteur de puissance cyclisme (Favero Assioma, SRM)', keywords: ['puissance', 'favero', 'assioma', 'srm', 'stages', 'quarq', 'pedales', 'w/kg', 'watts', 'cyclisme'] },
      { id: 'cardio', label: 'Cardiofréquencemètre & VRC/HRV (Polar H10, rMSSD)', keywords: ['cardio', 'frequence cardiaque', 'fc', 'polar h10', 'hrv', 'variabilite', 'rmssd', 'ceinture', 'sommeil', 'recuperation'] },
      { id: 'lactate', label: 'Analyseur de lactate (Lactate Scout, filière anaérobie)', keywords: ['lactate', 'lactatemie', 'lactate scout', 'lactate pro', 'mmol', 'seuil', 'demi fond', 'endurance'] },
      { id: 'isocinetisme', label: 'Dynamomètre isocinétique (Biodex, force maximale)', keywords: ['isocinetisme', 'isocinetique', 'biodex', 'dynamometre', 'force max'] },
      { id: 'impedancemetrie', label: 'Impédancemétrie / Composition corporelle (InBody, plis)', keywords: ['impedancemetre', 'inbody', 'tanita', 'composition corporelle', 'dexa', 'plis cutanes', 'nutrition', 'poids'] }
    ],
    coreTopics: ['gps', 'gnss', 'accelerometre', 'cellule', 'photoelectrique', 'puissance', 'vbt', 'encodeur', 'lineaire', 'cardiofrequencemetre', 'hrv', 'variabilite', 'cardiaque', 'rpe', 'cmj', 'sprint', 'vitesse', 'plateforme', 'force', 'capteur', 'inertiel', 'imu', 'charge', 'foster', 'borg', 'rmssd'],
    requiresLimits: true,
    minExpectedWords: 120
  },
  'exercice-02a': {
    title: "Exercice 02.a — Extraction Power Query & Monitoring Nutritionnel (Natation)",
    expectedDeliverable: "Requête Power Query active avec typage, colonnes relatives (Glucides_g_kg, Proteines_g_kg), règle d'alerte et analyse décisionnelle des risques (RED-S, glycogène, hydratation).",
    conceptClusters: [
      { id: 'pq', label: 'Requête Power Query & Étapes de transformation', keywords: ['power query', 'powerquery', 'requete', 'nettoyage', 'etapes', 'depivoter', 'transformer', 'typage', '12 nageurs'] },
      { id: 'nutrition', label: 'Monitoring nutritionnel glucides & protéines', keywords: ['nutrition', 'glucides', 'proteines', 'lipides', 'g/kg', 'g kg', 'apports', 'ration', 'calories', 'cible'] },
      { id: 'ratios', label: 'Colonnes calculées relatives (Glucides_g_kg, Proteines_g_kg)', keywords: ['glucides_g_kg', 'proteines_g_kg', 'colonnes', 'calculees', 'ratio', 'formule', '1 8 g kg', '7 10 g kg'] },
      { id: 'reds', label: 'Détection du risque de déficit énergétique (RED-S)', keywords: ['deficit', 'energetique', 'chronique', 'red-s', 'red s', 'biquotidien', 'glycogene', 'recuperation', 'mercredi', 'jeudi'] },
      { id: 'natation', label: 'Contextualisation sportive natation', keywords: ['natation', 'nageur', 'nageurs', 'bassin', 'volume', 'seance', 'entrainement'] }
    ],
    coreTopics: ['power query', 'requete', 'excel', 'nutrition', 'natation', 'glucides', 'proteines', 'lipides', 'g/kg', 'calories', 'hydratation', 'rpe', 'red-s', 'glycogene', 'recuperation', 'staff'],
    requiresLimits: false,
    minExpectedWords: 80
  },
  'exercice-02': {
    title: "Exercice 02.b — Quel outil pour quelle situation ?",
    expectedDeliverable: "10 cas décisionnels avec sélection de logiciel adapté (Nolio, WKO5, Kinovea, TrainingPeaks...), alternative et limites.",
    conceptClusters: [
      { id: 'ams', label: 'Plateforme centralisée AMS (Kitman Labs, Athlete Monitoring)', keywords: ['kitman', 'kitman labs', 'athlete monitoring', 'smartabase', 'coachmeplus', 'ams'] },
      { id: 'video', label: 'Analyse vidéo cinématique (Kinovea, Dartfish)', keywords: ['kinovea', 'video', 'dartfish', 'hudl', 'analyse video', 'angle'] },
      { id: 'muscu_soft', label: 'Planification musculation (TeamBuildr, BridgeBuildr)', keywords: ['teambuildr', 'bridgebuildr', 'trainheroic', 'musculation', 'charge'] },
      { id: 'cyclisme_soft', label: 'Analyse puissance cyclisme (WKO5, GoldenCheetah, TrainingPeaks)', keywords: ['wko5', 'wko', 'goldencheetah', 'trainingpeaks', 'intervals', 'cyclisme', 'ftp', 'puissance'] },
      { id: 'tableur_etl', label: 'Tableur & ETL (Excel, Power Query)', keywords: ['excel', 'power query', 'google sheets', 'tableur', 'automatisation'] },
      { id: 'mobile_tests', label: 'Applications de tests terrain (MyJump Lab, MySprint)', keywords: ['myjump', 'myjump lab', 'mysprint', 'applications', 'smartphone'] },
      { id: 'wellness_forms', label: 'Questionnaires bien-être (Google Forms, Hooper)', keywords: ['google forms', 'forms', 'hooper', 'questionnaire', 'sommeil'] },
      { id: 'vbt_soft', label: 'Logiciel VBT / Vitesse de barre (GymAware, Vitruve)', keywords: ['gymaware', 'vitruve', 'vbt', 'speed4lifts', 'encodeur'] },
      { id: 'gps_soft', label: 'Logiciel GPS club (Catapult OpenField, Sonra)', keywords: ['catapult', 'openfield', 'statsports', 'sonra', 'gps'] },
      { id: 'ia_scripts', label: 'Agents IA & Scripts d’aide (Python, Antigravity)', keywords: ['ia', 'agent', 'python', 'antigravity', 'chatgpt', 'notebooklm'] }
    ],
    coreTopics: ['excel', 'strava', 'garmin', 'nolio', 'trainingpeaks', 'intervals', 'wko5', 'kinovea', 'myjumplab', 'mysprint', 'myfitnesspal', 'csv', 'fit', 'tcx', 'gpx', 'charge', 'puissance', 'video', 'force-vitesse'],
    requiresLimits: true,
    minExpectedWords: 120
  },
  'exercice-03': {
    title: "Exercice 03 — Power Query : Optimisation Poids-Puissance & Profilage Cycliste",
    expectedDeliverable: "Transformation Power Query du dataset cyclisme, calculs de puissance relative (W/kg sur 5s, 5min, FTP), ratios nutritionnels (g/kg/j), identification des profils Grimpeur vs Sprinteur et réponses argumentées aux questions d'interprétation pour le staff.",
    conceptClusters: [
      { id: 'tidy_structure', label: 'Structuration des données & relations (Tidy Data)', keywords: ['tidy data', 'structure', 'relationnelle', 'standardisee', 'date', 'id_joueur', 'cycliste', 'dataset'] },
      { id: 'puissance_wkg', label: 'Calculs de puissance relative (W/kg)', keywords: ['w/kg', 'w kg', 'watt/kg', 'watts/kg', 'puissance relative', 'watts', 'poids puissance'] },
      { id: 'profils_ftp', label: 'Identification des profils (FTP, Pmax, 5s, 5min)', keywords: ['5s', '5 min', '5min', 'ftp', 'pmax', 'profil de puissance', 'ppr', 'cp'] },
      { id: 'grimpeur_sprinteur', label: 'Typologie Grimpeur vs Sprinteur', keywords: ['grimpeur', 'sprinteur', 'rouleur', 'puncheur', 'profil', 'typologie'] },
      { id: 'nutrition_reds', label: 'Recommandations nutritionnelles & RED-S', keywords: ['nutrition', 'glucides', 'proteines', 'red-s', 'red s', 'deficit', 'balance energetique'] }
    ],
    coreTopics: ['cyclisme', 'cycliste', 'w/kg', 'watts', 'poids', 'puissance', 'power query', 'grimpeur', 'sprinteur', 'ftp', 'pmax', 'glucides', 'proteines', 'nutrition', 'red-s', 'interpretation', 'denivele', 'entrainement'],
    requiresLimits: false,
    minExpectedWords: 80
  },
  'exercice-04': {
    title: "Exercice 04 — Concevoir ses propres outils numériques de suivi",
    expectedDeliverable: "Dispositif complet smartphone + tableur Excel : suivi Hooper, RPE Foster, carnet numérique d'entraînement et batterie de tests physiques automatisée.",
    conceptClusters: [
      { id: 'formulaire_collecte', label: 'Collecte smartphone (Google Forms, Tally, QR Code)', keywords: ['google forms', 'forms', 'tally', 'smartphone', 'qr code', 'formulaire', 'saisie'] },
      { id: 'hooper_dash', label: 'Suivi de récupération Hooper (Sommeil, stress, fatigue, courbatures)', keywords: ['hooper', 'sommeil', 'stress', 'fatigue', 'courbature', 'courbatures', 'score total', 'u18'] },
      { id: 'rpe_acwr', label: 'Quantification de la charge interne & ACWR (Foster, RPE)', keywords: ['rpe', 'foster', 'duree x rpe', 'charge aigue', 'charge chronique', 'acwr', 'ratio', 'ua'] },
      { id: 'alertes_format', label: 'Alertes conditionnelles & automatisation Excel', keywords: ['alertes conditionnelles', 'mise en forme conditionnelle', 'vert', 'orange', 'rouge', 'danger', 'seuil', 'alerte'] },
      { id: 'carnet_tests', label: 'Carnet d’entraînement & Suivi des tests physiques', keywords: ['carnet', 'journal', 'test', 'tests physiques', 'cmj', 'sprint', 'vma', '1rm', 'radar', 'longitudinal'] },
      { id: 'interactivite', label: 'Formules Excel & Tableaux de bord interactifs', keywords: ['segments', 'slicers', 'graphiques', 'interactifs', 'validation de donnees', 'formule', 'recherche', 'tcd', 'somme si', 'moyenne'] }
    ],
    coreTopics: ['hooper', 'sommeil', 'stress', 'fatigue', 'courbature', 'rpe', 'foster', 'carnet', 'batterie', 'test', 'vma', 'cmj', 'sprint', 'formule', 'si', 'recherche', 'validation', 'conditionnelle', 'alerte', 'excel', 'smartphone', 'formulaire'],
    requiresLimits: false,
    minExpectedWords: 80
  },
  'exercice-05': {
    title: "Exercice 05 — De la donnée à la décision : analyser et ajuster un entraînement",
    expectedDeliverable: "Analyse du cas Thomas (3 semaines), question scientifique précise, recherche IA vérifiée (≥3 sources), corpus NotebookLM, décision sur 4 jours avec limites et boucle de réévaluation.",
    conceptClusters: [
      { id: 'analyse_thomas', label: 'Analyse croisée des données de Thomas (Charge, RPE, sommeil, sprint/CMJ)', keywords: ['thomas', '2400', '1850', 'rpe', 'sommeil', 'sprint', 'saut', 'cmj', 'douleur', 'hypothese', 'projet professionnel'] },
      { id: 'question_scientifique', label: 'Formulation d’une question scientifique précise', keywords: ['question scientifique', 'litterature', 'mots cles', 'pubmed', 'consensus', 'scholar', 'recherche'] },
      { id: 'verification_sources', label: 'Veille IA & Vérification critique des sources (≥ 3 études)', keywords: ['verification', 'verifier', 'auteur', 'revue', 'niveau de preuve', 'population', 'generalisation', 'hallucination', 'etude'] },
      { id: 'corpus_notebooklm', label: 'Mini-corpus fermé dans NotebookLM (convergences, divergences, limites)', keywords: ['notebooklm', 'corpus', 'corpus ferme', 'convergences', 'divergences', 'limites', 'synthese'] },
      { id: 'decision_4jours', label: 'Décision argumentée pour les 4 prochains jours & limites', keywords: ['4 jours', 'match', 'decharge', 'reduire', 'maintenir', 'adapter', 'tapering', 'decision', 'incertitude', 'affirmer'] },
      { id: 'reevaluation', label: 'Boucle de réévaluation (3 à 5 indicateurs de suivi)', keywords: ['reevaluation', 'boucle', 'suivi', 'indicateurs', 'ajuster', 'observer'] }
    ],
    coreTopics: ['thomas', 'charge', 'rpe', 'sommeil', 'fatigue', 'sprint', 'saut', 'cmj', 'douleur', 'hypothese', 'question', 'pubmed', 'consensus', 'notebooklm', 'corpus', 'verification', 'decision', '4 jours', 'limites', 'reevaluation'],
    requiresLimits: true,
    minExpectedWords: 100
  },
  'exercice-05b': {
    title: "Exercice 05.b — Notion : Espace de suivi athlète (Clara Martin)",
    expectedDeliverable: "Espace Notion complet pour Clara Martin (Triathlon) : dossier individuel, base RPE/Hooper automatisée par formules, formulaire mobile de récolte, bases relationnelles (exercices, planification, tests), page nutrition hebdomadaire et réponses aux 3 questions d'analyse.",
    conceptClusters: [
      { id: 'dossier_athlete', label: 'Dossier individuel & profil physiologique (Clara Martin)', keywords: ['clara', 'martin', 'triathlon', 'vma', 'ftp', 'dossier', 'rotulien'] },
      { id: 'base_rpe_formules', label: 'Base RPE / Hooper avec formules Notion (Hooper, Charge UA, Feu)', keywords: ['hooper', 'charge', 'rpe', 'formule', 'prop(', 'feu', 'vigilance', 'sommeil'] },
      { id: 'formulaire_mobile', label: 'Formulaire mobile (Quiz Quotidien) & page de récolte', keywords: ['formulaire', 'quiz', 'recolte', 'mobile', 'masquer', 'staff'] },
      { id: 'bases_relationnelles', label: 'Bases relationnelles (Bibliothèque, Planification, Tests CMJ)', keywords: ['relation', 'bibliotheque', 'planification', 'tests', 'cmj', 'calendrier'] },
      { id: 'nutrition_menu', label: 'Page Nutrition & récupération hebdomadaire', keywords: ['nutrition', 'menu', 'recette', 'hydratation', 'glucides'] },
      { id: 'analyse_decision', label: 'Analyse de fatigue (CMJ 31,8 cm, genou 4/10) & décision staff', keywords: ['31,8', '31.8', 'genou', 'decharge', 'recuperation', 'fatigue'] }
    ],
    coreTopics: ['notion', 'clara', 'triathlon', 'hooper', 'rpe', 'formulaire', 'relation', 'cmj', 'genou', 'nutrition', 'decharge', 'formule'],
    requiresLimits: false,
    minExpectedWords: 100
  },
  'exercice-06': {
    title: "Exercice 06 — Créer une application et un agent IA pour le préparateur physique",
    expectedDeliverable: "Prototype d'application avec agent IA sous Antigravity : prompt système, distinction stricte Données/Analyse/Recommandation, tests de cohérence.",
    conceptClusters: [
      { id: 'prompt_system', label: 'Prompt système & Instructions méthodologiques', keywords: ['antigravity', 'agent', 'ia', 'intelligence artificielle', 'prompt', 'prompt systeme', 'instructions'] },
      { id: 'tripartition', label: 'Tripartition stricte Données / Analyse / Recommandation', keywords: ['donnees', 'analyse', 'recommandation', 'tripartition', 'separation', 'structure'] },
      { id: 'coherence_test', label: 'Tests de cohérence & Contrôle des hallucinations', keywords: ['test', 'coherence', 'fiabilite', 'hallucination', 'validation', 'metrologique'] },
      { id: 'interface_staff', label: 'Interface & Tableau de bord terrain pour le staff', keywords: ['interface', 'dashboard', 'utilisateur', 'staff', 'smartphone', 'cockpit'] }
    ],
    coreTopics: ['antigravity', 'agent', 'ia', 'intelligence artificielle', 'prompt', 'system', 'donnees', 'analyse', 'recommandation', 'decision', 'prototype', 'coherence', 'dashboard', 'interface'],
    requiresLimits: true,
    minExpectedWords: 100
  },
  'exercice-07': {
    title: "Exercice 07 — Mission finale : Modèle de lutte contre le surentraînement en football",
    expectedDeliverable: "Modèle algorithmique anti-surentraînement sur une équipe de football (20 joueurs, 6 semaines) : GPS, FC, RPE, Hooper, CMJ, Cockpit staff et prototype mobile.",
    conceptClusters: [
      { id: 'modele_global', label: 'Modèle algorithmique 20 joueurs & Surentraînement FOR/NFOR', keywords: ['surentrainement', 'overtraining', '20 joueurs', '6 semaines', 'effectif', 'surmenage', 'non fonctionnel', 'for', 'nfor'] },
      { id: 'gps_acwr_hsr', label: 'GPS, ACWR Distance, HSR & Sprints', keywords: ['gps', 'acwr', 'hsr', 'sprint', 'acceleration', 'deceleration', 'distance', 'catapult'] },
      { id: 'decouplage_derive', label: 'Découplage charge externe/interne & Dérive cardiaque FC', keywords: ['decouplage', 'derive cardiaque', 'fc', 'rpe', 'charge externe', 'charge interne', 'bpm', '12 km h'] },
      { id: 'hooper_cmj_score', label: 'Score composite de vulnérabilité, Hooper & CMJ', keywords: ['hooper', 'sommeil', 'cmj', 'detente', 'perte neuromusculaire', 'score de vulnerabilite'] },
      { id: 'cas_critiques', label: 'Matrice des cas critiques (Koulibaly, Claes, etc.)', keywords: ['koulibaly', 'claes', 'ibrahima', 'romain', 'alerte rouge', 'cas critique'] },
      { id: 'cockpit_staff', label: 'Cockpit staff interactif & Préconisations Semaine 7', keywords: ['cockpit', 'staff', 'semaine 7', 'plan d action', 'tapering', 'titularisation', 'entraineur'] },
      { id: 'proto_mobile', label: 'Prototypage de l’application mobile terrain', keywords: ['mobile', 'application', 'smartphone', 'check in', 'notification', 'ecran athlete', 'ecran preparateur'] }
    ],
    coreTopics: ['football', 'surentrainement', 'overtraining', 'gps', 'acwr', 'hsr', 'sprint', 'deceleration', 'acceleration', 'hooper', 'sommeil', 'rpe', 'foster', 'cmj', 'cockpit', 'dashboard', 'staff', 'entraineur', 'decouplage', 'derive', 'tapering', 'koulibaly', 'claes', 'mobile'],
    requiresLimits: true,
    minExpectedWords: 150
  }
}

export const GENERIC_SPORT_TERMS = [
  'sport', 'athlete', 'entrainement', 'preparateur', 'physique', 'performance', 
  'charge', 'seance', 'physiologique', 'biomecanique', 'musculaire', 'recuperation', 
  'vitesse', 'puissance', 'force', 'cardio', 'frequence', 'coeur', 'fatigue', 
  'joueur', 'staff', 'terrain', 'mesure', 'capteur', 'donnees', 'cardiaque'
]

export async function extractTextFromFile(file: File): Promise<string> {
  const name = (file.name || '').toLowerCase()
  try {
    if (name.endsWith('.txt') || name.endsWith('.csv')) {
      return await file.text()
    }
    if (name.endsWith('.docx')) {
      try {
        const mammothModule = await import('mammoth/mammoth.browser.js')
        const mammoth = mammothModule.default || mammothModule
        const buffer = await file.arrayBuffer()
        const res = await mammoth.extractRawText({ arrayBuffer: buffer })
        return res.value || ''
      } catch (e) {
        console.warn('Erreur lecture mammoth docx:', e)
      }
    }
    if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
      try {
        const XLSX = await import('xlsx')
        const buffer = await file.arrayBuffer()
        // Options sécurisées : désactiver l'évaluation de formules, styles et HTML pour contrer Prototype Pollution et DoS
        const wb = XLSX.read(buffer, {
          type: 'array',
          cellFormula: false,
          cellHTML: false,
          cellStyles: false,
          sheetRows: 500
        })
        let fullCsv = ''
        wb.SheetNames.forEach(sheetName => {
          const sheet = wb.Sheets[sheetName]
          if (sheet) {
            fullCsv += `\n--- Feuille: ${sheetName} ---\n`
            fullCsv += XLSX.utils.sheet_to_csv(sheet)
          }
        })
        return fullCsv
      } catch (e) {
        console.warn('Erreur lecture xlsx:', e)
      }
    }
    if (name.endsWith('.pdf')) {
      try {
        const buffer = await file.arrayBuffer()
        const uint8 = new Uint8Array(buffer)
        const binaryStr = Array.from(uint8.subarray(0, Math.min(uint8.length, 600000)))
          .map(b => String.fromCharCode(b))
          .join('')
        
        // Extraction des mots utiles dans le flux PDF
        const words = binaryStr.match(/[A-Za-zÀ-ÿ0-9\-\']{3,}/g) || []
        const pdfNoise = new Set(['obj', 'endobj', 'stream', 'endstream', 'xref', 'trailer', 'startxref', 'flatedecode', 'font', 'type', 'subtype', 'catalog', 'pages', 'parent', 'kids', 'count', 'mediabox', 'contents', 'resources'])
        const cleanWords = words.filter(w => !pdfNoise.has(w.toLowerCase()))
        
        const commonFrench = new Set(['le', 'la', 'les', 'de', 'du', 'des', 'et', 'en', 'un', 'une', 'pour', 'dans', 'sur', 'avec', 'par', 'est', 'sont', 'qui', 'que', 'pas', 'plus', 'ce', 'cette', 'au', 'aux', 'sport', 'capteur', 'charge', 'puissance', 'seance', 'entrainement', 'vitesse', 'force', 'cardio', 'frequence', 'coeur', 'fatigue', 'joueur', 'mesure', 'donnees', 'cardiaque'])
        const frenchCount = cleanWords.filter(w => commonFrench.has(w.toLowerCase())).length
        if (cleanWords.length >= 10 && (frenchCount >= 3 || (cleanWords.length > 0 && frenchCount / cleanWords.length > 0.04))) {
          return cleanWords.join(' ')
        }
      } catch (e) {
        console.warn('Erreur lecture PDF:', e)
      }
    }
  } catch (err) {
    console.warn("Erreur d'extraction de texte:", err)
  }
  return ''
}

export async function extractTextFromDataUrl(dataUrl: string, fileName: string): Promise<string> {
  if (!dataUrl) return ''
  try {
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
    const binaryStr = atob(base64)
    const len = binaryStr.length
    const bytes = new Uint8Array(len)
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryStr.charCodeAt(i)
    }
    const lower = (fileName || '').toLowerCase()
    if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
      return new TextDecoder('utf-8').decode(bytes)
    }
    if (lower.endsWith('.docx')) {
      try {
        const mammothModule = await import('mammoth/mammoth.browser.js')
        const mammoth = mammothModule.default || mammothModule
        const res = await mammoth.extractRawText({ arrayBuffer: bytes.buffer })
        return res.value || ''
      } catch (e) {
        console.warn('Erreur lecture mammoth depuis base64:', e)
      }
    }
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      try {
        const XLSX = await import('xlsx')
        // Options sécurisées : désactiver l'évaluation de formules, styles et HTML pour contrer Prototype Pollution et DoS
        const wb = XLSX.read(bytes.buffer, {
          type: 'array',
          cellFormula: false,
          cellHTML: false,
          cellStyles: false,
          sheetRows: 500
        })
        let fullCsv = ''
        wb.SheetNames.forEach(sheetName => {
          const sheet = wb.Sheets[sheetName]
          if (sheet) {
            fullCsv += `\n--- Feuille: ${sheetName} ---\n`
            fullCsv += XLSX.utils.sheet_to_csv(sheet)
          }
        })
        return fullCsv
      } catch (e) {
        console.warn('Erreur lecture xlsx depuis base64:', e)
      }
    }
    if (lower.endsWith('.pdf')) {
      try {
        const words = binaryStr.match(/[A-Za-zÀ-ÿ0-9\-\']{3,}/g) || []
        const pdfNoise = new Set(['obj', 'endobj', 'stream', 'endstream', 'xref', 'trailer', 'startxref', 'flatedecode', 'font', 'type', 'subtype', 'catalog', 'pages', 'parent', 'kids', 'count', 'mediabox', 'contents', 'resources'])
        const cleanWords = words.filter(w => !pdfNoise.has(w.toLowerCase()))
        const commonFrench = new Set(['le', 'la', 'les', 'de', 'du', 'des', 'et', 'en', 'un', 'une', 'pour', 'dans', 'sur', 'avec', 'par', 'est', 'sont', 'qui', 'que', 'pas', 'plus', 'ce', 'cette', 'au', 'aux', 'sport', 'capteur', 'charge', 'puissance', 'seance', 'entrainement', 'vitesse', 'force', 'cardio', 'frequence', 'coeur', 'fatigue', 'joueur', 'mesure', 'donnees', 'cardiaque'])
        const frenchCount = cleanWords.filter(w => commonFrench.has(w.toLowerCase())).length
        if (cleanWords.length >= 10 && (frenchCount >= 3 || (cleanWords.length > 0 && frenchCount / cleanWords.length > 0.04))) {
          return cleanWords.join(' ')
        }
      } catch (e) {
        console.warn('Erreur lecture PDF depuis base64:', e)
      }
    }
  } catch (err) {
    console.warn('Erreur décodage base64 pour texte:', err)
  }
  return ''
}

function matchesKeyword(normalizedText: string, kw: string): boolean {
  const kwNorm = normalizeTextForAi(kw)
  if (!kwNorm) return false
  const escaped = kwNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const suffix = kwNorm.length <= 3 ? '' : 's?'
  return new RegExp(`(?:^|\\s)${escaped}${suffix}(?:\\s|$)`).test(normalizedText)
}

const QUIZ_STOPWORDS = new Set([
  'dans', 'avec', 'pour', 'sans', 'plus', 'etre', 'avoir', 'faire', 'comme', 'entre',
  'tout', 'tous', 'toute', 'toutes', 'cette', 'sont', 'etre', 'plus', 'moins', 'leur',
  'leurs', 'elle', 'elles', 'nous', 'vous', 'mais', 'donc', 'alors', 'ainsi', 'chez',
  'dont', 'quand', 'quel', 'quelle', 'quels', 'quelles', 'vers', 'sous', 'tres', 'bien',
  'plutot', 'suite', 'partir', 'niveau', 'cours', 'terrain', 'situation', 'reponse'
])

export function evaluateOpenQuizAnswer(
  studentText: string,
  expectedCriteria: string[] = [],
  maxPoints: number = 2,
  questionText: string = ''
): { points: number; isCorrect: boolean; feedback: string; matchedCount: number; totalCriteria: number } {
  const clean = (studentText || '').trim()
  const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0

  if (words < 6) {
    return {
      points: 0,
      isCorrect: false,
      feedback: `Réponse insuffisante (${words} mot(s)). Développez votre réflexion en mobilisant les concepts du module.`,
      matchedCount: 0,
      totalCriteria: expectedCriteria.length
    }
  }

  const normAnswer = normalizeTextForAi(clean)
  const matchedCriteriaLabels: string[] = []
  const missingCriteriaLabels: string[] = []

  expectedCriteria.forEach(crit => {
    const critTitle = crit.split(':')[0].trim()
    const tokens = normalizeTextForAi(crit)
      .split(' ')
      .filter(t => t.length >= 4 && !QUIZ_STOPWORDS.has(t))
    const uniqueTokens = Array.from(new Set(tokens))
    const hitCount = uniqueTokens.filter(tok => matchesKeyword(normAnswer, tok)).length
    // Un critère est validé s'il y a au moins 2 mots-clés distincts du critère (ou 1 si le critère est très court)
    const threshold = uniqueTokens.length <= 3 ? 1 : 2
    if (hitCount >= threshold) {
      matchedCriteriaLabels.push(critTitle)
    } else {
      missingCriteriaLabels.push(critTitle)
    }
  })

  // Vérifier aussi les termes généraux du sport/question en cas de formulation très libre
  const qTokens = Array.from(new Set(normalizeTextForAi(questionText).split(' ').filter(t => t.length >= 5 && !QUIZ_STOPWORDS.has(t))))
  const qHits = qTokens.filter(t => matchesKeyword(normAnswer, t)).length
  const domainHits = GENERIC_SPORT_TERMS.filter(t => matchesKeyword(normAnswer, t)).length
  const hasReasoning = /parce que|car|donc|afin de|permet de|ce qui|implique|cependant|toutefois|limite|contexte|adapter|croiser|comparer/i.test(clean)

  const totalCrit = expectedCriteria.length
  const matchedCount = matchedCriteriaLabels.length

  // Hors-sujet strict sur question ouverte
  if (totalCrit > 0 && matchedCount === 0 && domainHits === 0 && qHits === 0) {
    return {
      points: 0,
      isCorrect: false,
      feedback: `⚠️ Hors-sujet détecté (${words} mots) : aucun des concepts attendus (${expectedCriteria.map(c => c.split(':')[0].trim()).join(', ')}) n'apparaît dans votre réponse.`,
      matchedCount: 0,
      totalCriteria: totalCrit
    }
  }

  let ratio = 0
  if (totalCrit > 0) {
    const critRatio = matchedCount / totalCrit
    const depthRatio = Math.min(1, words / 35)
    const reasonBonus = hasReasoning ? 0.12 : 0
    ratio = Math.min(1, 0.72 * critRatio + 0.16 * depthRatio + reasonBonus)
  } else {
    ratio = Math.min(1, (words >= 20 ? 0.7 : 0.4) + (hasReasoning ? 0.3 : 0))
  }

  // Arrondi au demi-point (0, 0.5, 1.0, 1.5, 2.0)
  const rawPts = maxPoints * ratio
  const points = Math.min(maxPoints, Math.max(0, Math.round(rawPts * 2) / 2))
  const isCorrect = points >= maxPoints * 0.75

  let feedback = ''
  if (points >= maxPoints) {
    feedback = `🌟 Excellente réflexion (${words} mots, ${matchedCount}/${totalCrit} critères validés : ${matchedCriteriaLabels.join(', ')}). Raisonnement structuré et nuancé.`
  } else if (points >= maxPoints * 0.75) {
    feedback = `✅ Bonne réflexion (${words} mots, ${matchedCount}/${totalCrit} critères validés : ${matchedCriteriaLabels.join(', ')}).${missingCriteriaLabels.length ? ' À compléter sur : ' + missingCriteriaLabels[0] + '.' : ''}`
  } else if (points > 0) {
    feedback = `⏳ Réponse partielle (${words} mots, ${matchedCount}/${totalCrit} critère(s) validé(s)).${missingCriteriaLabels.length ? ' Pistes à développer : ' + missingCriteriaLabels.slice(0, 2).join(', ') + '.' : ' Précisez votre justification.'}`
  } else {
    feedback = `⚠️ Réponse trop superficielle ou décalée (${words} mots) : 0 critère attendu validé. Appuyez-vous sur les concepts clés du module.`
  }

  return { points, isCorrect, feedback, matchedCount, totalCriteria: totalCrit }
}

function buildZeroCriteria(
  levelLabel: string,
  comments: [string, string, string, string, string, string]
): AiCriterion[] {
  const specs: Array<[string, number]> = [
    ["Critère 1 – Compréhension et respect de la consigne", 15],
    ["Critère 2 – Exactitude des contenus", 25],
    ["Critère 3 – Maîtrise de la méthode", 20],
    ["Critère 4 – Maîtrise technique et numérique", 20],
    ["Critère 5 – Analyse, interprétation et justification", 15],
    ["Critère 6 – Qualité et clarté de la production", 5]
  ]
  return specs.map(([name, weight], i) => ({
    name,
    weightPct: weight,
    level: 0,
    levelLabel,
    score: 0.0,
    maxScore: weight,
    comment: comments[i]
  }))
}

export function generateCriteriaBasedAiCorrection(file: SubmittedFile, extractedText: string = '', userNotes: string = ''): AiCorrection {
  const targetExId = file?.exerciseId || 'exercice-01'
  const rubric = EXERCISE_RUBRICS[targetExId] || EXERCISE_RUBRICS['exercice-01']

  // Évaluer UNIQUEMENT le contenu réel produit par l'étudiant (jamais le nom du fichier)
  const studentNotes = (userNotes || '').trim()
  const studentExtracted = (extractedText || '').trim()
  const rawContent = `${studentNotes} ${studentExtracted}`.trim()

  const contentWords = rawContent.match(/[a-zà-ÿ0-9_-]+/gi) || []
  const contentWordCount = contentWords.length

  const isXlsx = (file?.originalFileName || '').toLowerCase().endsWith('.xlsx') ||
                 (file?.originalFileName || '').toLowerCase().endsWith('.xls') ||
                 (file?.fileType || '').includes('sheet') ||
                 (file?.fileType || '').includes('excel')

  // 1. RÈGLE STRICTE : AUCUN POINT SI TRAVAIL NON RENDU, VIDE OU ILLISIBLE (< 15 mots exploitables)
  const isDocumentEmpty = !file || contentWordCount < 15 || (file.fileSize || 0) < 50 && contentWordCount < 15

  if (isDocumentEmpty) {
    const zeroCriteria = buildZeroCriteria("Niveau 0 – Non rendu / Document vide", [
      "Document vide, illisible ou non rendu : aucun travail exploitable remis. Aucun point attribué (0 pt).",
      "Aucun concept scientifique ou physiologique mobilisé.",
      "Démarche méthodologique absente ou non évaluable.",
      "Aucun outil technologique, capteur ni traitement numérique exploité.",
      "Aucune analyse critique, justification physiologique ni recul observable.",
      "Fichier non remis, vide ou sans texte extractible."
    ])

    const emptySummary = `❌ AUCUN POINT ATTRIBUÉ (0.0/20) : ${!file ? 'Exercice non rendu.' : 'Document vide ou sans texte extractible (' + contentWordCount + ' mot(s)).'} Conformément au barème académique officiel, un travail non rendu ou vide reçoit strictement 0/20.`

    return {
      status: 'analyzed',
      suggestedScore: 0.0,
      maxScore: 20,
      totalPoints100: 0.0,
      criteriaTable: zeroCriteria,
      summary: emptySummary,
      strengths: [],
      improvements: [
        `Déposer un document complété contenant l'intégralité du travail rédigé pour ${rubric.title}.`,
        "Vérifier que votre fichier (.docx, .xlsx ou .pdf textuel) contient bien du texte ou des données lisibles avant soumission.",
        "Consulter les consignes et le document modèle sur la plateforme."
      ],
      nextSteps: [
        "Télécharger le modèle de travail officiel (.docx, .xlsx ou Google Docs).",
        "Rédiger les réponses aux questions et études de cas.",
        "Déposer à nouveau le livrable complété pour analyse formative."
      ],
      detailedFeedback: emptySummary,
      correctedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
      modelUsed: 'Évaluateur Pédagogique IA (HECh Sport Sciences — Grille 6 Critères — Barème Strict)'
    }
  }

  // 2. EXTRACTION NORMALISÉE & SUPPRESSION DES CONSIGNES OFFICIELLES (POUR ÉVALUER UNIQUEMENT LE TRAVAIL RÉEL DE L'ÉTUDIANT)
  const normalizedRaw = normalizeTextForAi(rawContent)
  let studentOnlyNormalized = ` ${normalizedRaw} `
  const consignesHitsByEx: Record<string, number> = {}
  let totalConsignesHits = 0
  let bestConsignesEx = ''
  let bestConsignesHits = 0

  for (const [exId, sigs] of Object.entries(OFFICIAL_CONSIGNES_SIGNATURES)) {
    let hits = 0
    for (const sig of sigs) {
      if (studentOnlyNormalized.includes(` ${sig} `) || studentOnlyNormalized.includes(sig)) {
        hits++
        studentOnlyNormalized = studentOnlyNormalized.split(sig).join(' ')
      }
    }
    if (hits > 0) {
      consignesHitsByEx[exId] = hits
      totalConsignesHits += hits
      if (hits > bestConsignesHits) {
        bestConsignesHits = hits
        bestConsignesEx = exId
      }
    }
  }

  const rawWordCount = normalizedRaw ? normalizedRaw.split(' ').filter(Boolean).length : 0
  const normalizedFull = studentOnlyNormalized.replace(/\s+/g, ' ').trim()
  const studentOnlyWordCount = normalizedFull ? normalizedFull.split(' ').filter(Boolean).length : 0

  // Détection stricte des consignes vierges / fichier non complété / consignes d'un autre exercice
  const isUntouchedTemplate = totalConsignesHits >= 3 && studentOnlyWordCount < 25
  const isWrongExerciseConsignes =
    !!bestConsignesEx &&
    bestConsignesEx !== targetExId &&
    bestConsignesHits >= 4 &&
    (consignesHitsByEx[targetExId] || 0) === 0

  if (isUntouchedTemplate || isWrongExerciseConsignes) {
    const otherTitle = bestConsignesEx ? (EXERCISE_RUBRICS[bestConsignesEx]?.title || bestConsignesEx) : ''
    const isOther = !!bestConsignesEx && bestConsignesEx !== targetExId
    const reason = isOther
      ? `Mauvais exercice / consignes non complétées : le fichier contient les consignes de « ${otherTitle} » sans travail personnel répondant à « ${rubric.title} ».`
      : `Document non complété : le fichier déposé ne contient que les consignes officielles (${totalConsignesHits} blocs d'énoncé) sans réponses rédigées.`

    const zeroCriteria = buildZeroCriteria("Niveau 0 – Consignes vierges / Mauvais exercice", [
      reason,
      "Aucune réponse personnelle ni contenu scientifique rédigé par l'étudiant.",
      "Aucune démarche personnelle observable en dehors de l'énoncé.",
      "Aucun traitement numérique ou outil personnel produit.",
      "Aucune analyse ni interprétation personnelle.",
      "Document vierge ou inapproprié pour cet exercice (0/20)."
    ])

    const tplSummary = isOther
      ? `⚠️ MAUVAIS EXERCICE / CONSIGNES DÉPOSÉES (0.0/20) : Vous avez déposé les consignes de « ${otherTitle} » au lieu de votre travail pour « ${rubric.title} ». Aucun point attribué.`
      : `⚠️ CONSIGNES VIERGES / NON COMPLÉTÉ (0.0/20) : Vous avez déposé l'énoncé officiel sans rédiger vos réponses (${studentOnlyWordCount} mot(s) personnel(s)). Veuillez compléter le document avant de le soumettre.`

    return {
      status: 'analyzed',
      suggestedScore: 0.0,
      maxScore: 20,
      totalPoints100: 0.0,
      criteriaTable: zeroCriteria,
      summary: tplSummary,
      strengths: [],
      improvements: [
        isOther
          ? `Déposer le travail correspondant à « ${rubric.title} » (et non l'énoncé de « ${otherTitle} »).`
          : `Rédiger vos propres réponses, justifications et analyses dans le document pour « ${rubric.title} ».`,
        `Livrable attendu : ${rubric.expectedDeliverable}`
      ],
      nextSteps: [
        "Ouvrir le fichier et vérifier que vos réponses personnelles y figurent bien.",
        "Redéposer le document complété dans votre Espace Membre."
      ],
      detailedFeedback: tplSummary,
      correctedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
      modelUsed: 'Évaluateur Pédagogique IA (HECh Sport Sciences — Grille 6 Critères v3.1 — Lecture des Consignes & Réponses Réelles)'
    }
  }

  const matchedClusters: ConceptCluster[] = []
  const missingClusters: ConceptCluster[] = []

  const clusters = rubric.conceptClusters || []
  clusters.forEach(cl => {
    const isMatched = cl.keywords.some(kw => matchesKeyword(normalizedFull, kw))
    if (isMatched) {
      matchedClusters.push(cl)
    } else {
      missingClusters.push(cl)
    }
  })

  const coreTopics = rubric.coreTopics || []
  const matchedCoreTopics = coreTopics.filter(term => matchesKeyword(normalizedFull, term))
  const matchedDomain = GENERIC_SPORT_TERMS.filter(term => matchesKeyword(normalizedFull, term))

  // Détection croisée : le contenu personnel correspond-il clairement à un AUTRE exercice ?
  let bestOtherId = ''
  let bestOtherTitle = ''
  let bestOtherClusters = 0
  for (const [otherId, otherRubric] of Object.entries(EXERCISE_RUBRICS)) {
    if (otherId === targetExId) continue
    const otherMatches = (otherRubric.conceptClusters || []).filter(cl =>
      cl.keywords.some(kw => matchesKeyword(normalizedFull, kw))
    ).length
    if (otherMatches > bestOtherClusters) {
      bestOtherClusters = otherMatches
      bestOtherId = otherId
      bestOtherTitle = otherRubric.title
    }
  }
  const isWrongExercise = matchedClusters.length <= 1 && bestOtherClusters >= 3 && bestOtherClusters >= matchedClusters.length + 2

  // Détection stricte du hors-sujet : s'applique à TOUS les types de fichiers (Word, PDF, Excel, texte)
  const isNoConceptMatch = matchedClusters.length === 0 && matchedCoreTopics.length <= 1
  const isOffTopic = isNoConceptMatch || isWrongExercise

  if (isOffTopic) {
    const offTopicReason = isWrongExercise
      ? `Document déposé au mauvais endroit : le contenu correspond à « ${bestOtherTitle} » et non à « ${rubric.title} ».`
      : `Contenu hors-sujet : aucun concept spécifique attendu pour « ${rubric.title} » n'a été détecté.`

    const zeroCriteria = buildZeroCriteria("Niveau 0 – Hors-sujet / Non conforme", [
      offTopicReason,
      "Aucun concept scientifique ou méthodologique attendu pour cet exercice n'est mobilisé.",
      "La démarche ne répond pas aux consignes de l'exercice sélectionné.",
      "Les outils ou traitements attendus pour cet exercice sont absents.",
      "Aucune justification pertinente par rapport aux études de cas demandées.",
      "Document non recevable pour cet exercice (hors-sujet ou mauvais fichier)."
    ])

    const offSummary = isWrongExercise
      ? `⚠️ MAUVAIS EXERCICE DÉTECTÉ (0.0/20) : Le fichier remis semble correspondre à « ${bestOtherTitle} » (${bestOtherClusters} notions détectées) plutôt qu'à « ${rubric.title} ». Veuillez déposer le bon fichier.`
      : `⚠️ ALERTE HORS-SUJET (0.0/20) : Le document remis ne correspond pas aux consignes de « ${rubric.title} ». Aucun des concepts attendus (${clusters.length} composantes) n'a été identifié.`

    return {
      status: 'analyzed',
      suggestedScore: 0.0,
      maxScore: 20,
      totalPoints100: 0.0,
      criteriaTable: zeroCriteria,
      summary: offSummary,
      strengths: [],
      improvements: [
        isWrongExercise
          ? `Vérifier le fichier sélectionné : vous avez déposé un travail correspondant à « ${bestOtherTitle} ».`
          : `Relire attentivement les consignes de « ${rubric.title} ».`,
        `Produire le livrable attendu : ${rubric.expectedDeliverable}`,
        "Déposer le document réellement complété pour cet exercice."
      ],
      nextSteps: [
        "Consulter la fiche d'exercice sur la plateforme.",
        "Vérifier le contenu du fichier avant un nouveau dépôt."
      ],
      detailedFeedback: offSummary,
      correctedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
      modelUsed: 'Évaluateur Pédagogique IA (HECh Sport Sciences — Grille 6 Critères v3.1 — Lecture des Consignes & Réponses Réelles)'
    }
  }

  // Ratios de couverture (sans plancher artificiel, évalués uniquement sur studentOnlyNormalized)
  const totalClusters = Math.max(1, clusters.length)
  const r_concept = matchedClusters.length / totalClusters
  const r_core = Math.min(1.0, matchedCoreTopics.length / Math.max(4, Math.min(8, Math.ceil(coreTopics.length * 0.45))))
  const r_domain = Math.min(1.0, matchedDomain.length / 6.0)

  // Détection des marqueurs techniques et méthodologiques sur le texte personnel de l'étudiant
  const hasLimits = /limite|biais|inconvenient|imprecision|derivation|estimation|fiabilite|validite|artefact|deriver|recul|bruit|perte|decrochage|derive/i.test(normalizedFull)
  const hasJustifications = /parce que|justification|permet de|en raison|car|objectif|protocole|afin de|pour mesurer|choisi|pertinent|justifie|argument|recommandation/i.test(normalizedFull)
  const hasHzOrMath = /hz|hertz|ms|milliseconde|km h|m s|w kg|watt|joule|echantillonnage|formule|ratio|ecart type|moyenne|z score|acwr|rpe|1rm|vma|cmj|g kg|ftp|pmax/i.test(normalizedFull)
  const r_tech =
    0.40 * (hasHzOrMath ? 1.0 : 0.15) +
    0.40 * (hasJustifications ? 1.0 : 0.15) +
    0.20 * (rubric.requiresLimits ? (hasLimits ? 1.0 : 0.10) : 0.80)

  const isPdf = (file?.originalFileName || '').toLowerCase().endsWith('.pdf') || (file?.fileType || '').includes('pdf')
  const needsTeacherVisualCheck = (isXlsx || isPdf) && (file?.fileSize || 0) >= 10000 && studentOnlyWordCount < 50

  // 3 dimensions explicites demandées :
  // 1) Pertinence métier de préparateur physique
  const ppTerms = ['preparateur', 'athlete', 'joueur', 'sportif', 'staff', 'entraineur', 'coach', 'seance', 'microcycle', 'entrainement', 'recuperation', 'fatigue', 'blessure', 'prevention', 'individualisation', 'charge', 'affutage', 'tapering', 'terrain', 'match', 'competition']
  const matchedPpTerms = ppTerms.filter(t => matchesKeyword(normalizedFull, t))
  const r_pp_metier = Math.min(1.0, matchedPpTerms.length / 5.0)

  // 2) Maîtrise des logiciels (Excel, Power Query, formules, TCD, outils numériques)
  const excelSoftwareTerms = ['excel', 'power query', 'powerquery', 'tcd', 'tableau croise', 'formule', 'moyenne', 'somme', 'si', 'recherchev', 'recherchex', 'xlookup', 'vlookup', 'conditionnelle', 'validation', 'segment', 'slicer', 'graphique', 'requete', 'csv', 'fit', 'gpx', 'wko5', 'kinovea', 'nolio', 'trainingpeaks', 'intervals', 'catapult', 'notebooklm', 'antigravity', 'python', 'google forms']
  const matchedSoftwareTerms = excelSoftwareTerms.filter(t => matchesKeyword(normalizedFull, t))
  const hasExcelFormulas = /=(?:somme|sum|moyenne|average|si|if|recherchev|vlookup|xlookup|nb\.si|countif|max|min|stdev|ecartype)/i.test(rawContent)
  const requiresExcelFocus = ['exercice-02a', 'exercice-03', 'exercice-04', 'exercice-07'].includes(targetExId)
  const r_software = requiresExcelFocus
    ? Math.min(1.0, (matchedSoftwareTerms.length + (hasExcelFormulas ? 2 : 0) + (isXlsx ? 1.5 : 0)) / 5.0)
    : Math.min(1.0, (matchedSoftwareTerms.length + (hasExcelFormulas ? 1 : 0)) / 3.5)

  // 3) Bonne interprétation des données pour un préparateur physique
  const interpTerms = ['interpretation', 'interpreter', 'signifie', 'suggere', 'indique', 'tendance', 'evolution', 'comparer', 'croiser', 'baseline', 'reference', 'individuel', 'alerte', 'decision', 'ajuster', 'reduire', 'augmenter', 'maintenir', 'adapter', 'decharge', 'surcharge', 'surmenage', 'recuperation']
  const matchedInterpTerms = interpTerms.filter(t => matchesKeyword(normalizedFull, t))
  const hasDataInterpretation = matchedInterpTerms.length >= 2 || (hasJustifications && matchedInterpTerms.length >= 1)
  const r_interp = Math.min(1.0, (matchedInterpTerms.length + (hasJustifications ? 1.5 : 0) + (hasLimits ? 1.0 : 0)) / 5.5)

  // Ratio de profondeur et densité sur le texte personnel uniquement
  const r_depth = isXlsx
    ? Math.min(1.0, studentOnlyWordCount / 60.0)
    : Math.min(1.0, studentOnlyWordCount / Math.max(60, rubric.minExpectedWords))

  const criteriaTable: AiCriterion[] = []

  // CRITÈRE 1 – COMPRÉHENSION, CONSIGNE & PERTINENCE MÉTIER PRÉPARATEUR PHYSIQUE (15 %)
  const q1 = 0.50 * r_concept + 0.25 * r_pp_metier + 0.15 * r_depth + 0.10 * r_core
  const c1_score = Math.min(15.0, Math.round(15.0 * q1 * 10) / 10)
  const c1_ratio = c1_score / 15.0
  let c1_level = 1
  let c1_label = "Niveau 1 – Maîtrise insuffisante (Amorcée)"
  let c1_comment = `Consigne et ancrage métier partiels (${matchedClusters.length}/${totalClusters} composantes, ${matchedPpTerms.length} repère(s) métier). Relier davantage au rôle du préparateur physique.`
  if (c1_ratio >= 0.85) {
    c1_level = 4
    c1_label = "Niveau 4 – Maîtrise excellente"
    c1_comment = `Excellente maîtrise de la consigne et forte pertinence métier (${matchedClusters.length}/${totalClusters} composantes) : réponses directement ancrées dans la pratique du préparateur physique.`
  } else if (c1_ratio >= 0.70) {
    c1_level = 3
    c1_label = "Niveau 3 – Maîtrise satisfaisante"
    c1_comment = `Consigne bien respectée (${matchedClusters.length}/${totalClusters} composantes) et posture cohérente avec le métier de préparateur physique.`
  } else if (c1_ratio >= 0.50) {
    c1_level = 2
    c1_label = "Niveau 2 – Maîtrise partielle (En cours)"
    c1_comment = `Consigne globalement comprise (${matchedClusters.length}/${totalClusters} composantes). Préciser les implications concrètes pour l'athlète et le staff.`
  }
  criteriaTable.push({
    name: "Critère 1 – Compréhension, consigne & pertinence métier (Préparateur Physique)",
    weightPct: 15,
    level: c1_level,
    levelLabel: c1_label,
    score: c1_score,
    maxScore: 15,
    comment: c1_comment
  })

  // CRITÈRE 2 – EXACTITUDE DES CONTENUS (25 %)
  const q2 = 0.65 * r_concept + 0.20 * r_core + 0.15 * r_tech
  const c2_score = Math.min(25.0, Math.round(25.0 * q2 * 10) / 10)
  const c2_ratio = c2_score / 25.0
  let c2_level = 1
  let c2_label = "Niveau 1 – Maîtrise insuffisante (Amorcée)"
  let c2_comment = `Vocabulaire scientifique initial (${matchedClusters.length} composante(s) validée(s)). Approfondir les grandeurs physiologiques et métrologiques.`
  if (c2_ratio >= 0.85) {
    c2_level = 4
    c2_label = "Niveau 4 – Maîtrise excellente"
    c2_comment = `Richesse terminologique et exactitude remarquable : notions mobilisées avec justesse et rigueur scientifique.`
  } else if (c2_ratio >= 0.70) {
    c2_level = 3
    c2_label = "Niveau 3 – Maîtrise satisfaisante"
    c2_comment = `Bonne exactitude scientifique (${matchedClusters.length} composantes techniques mobilisées). Vocabulaire de préparation physique bien maîtrisé.`
  } else if (c2_ratio >= 0.50) {
    c2_level = 2
    c2_label = "Niveau 2 – Maîtrise partielle (En cours)"
    c2_comment = `Notions techniques identifiées, exactitude globale correcte avec des points de précision à consolider.`
  }
  criteriaTable.push({
    name: "Critère 2 – Exactitude des contenus",
    weightPct: 25,
    level: c2_level,
    levelLabel: c2_label,
    score: c2_score,
    maxScore: 25,
    comment: c2_comment
  })

  // CRITÈRE 3 – MAÎTRISE DE LA MÉTHODE (20 %)
  const q3 = 0.50 * r_concept + 0.30 * r_tech + 0.20 * r_depth
  const c3_score = Math.min(20.0, Math.round(20.0 * q3 * 10) / 10)
  const c3_ratio = c3_score / 20.0
  let c3_level = 1
  let c3_label = "Niveau 1 – Maîtrise insuffisante (Amorcée)"
  let c3_comment = "Démarche en amorce : choix formulés sans explicitation complète de la chaîne de décision méthodique."
  if (c3_ratio >= 0.85) {
    c3_level = 4
    c3_label = "Niveau 4 – Maîtrise excellente"
    c3_comment = "Excellente démarche méthodologique : articulation logique éprouvée, justifications étayées et recul professionnel."
  } else if (c3_ratio >= 0.70) {
    c3_level = 3
    c3_label = "Niveau 3 – Maîtrise satisfaisante"
    c3_comment = "Bonne démarche de terrain : logique d'intervention structurée sur l'ensemble des cas traités."
  } else if (c3_ratio >= 0.50) {
    c3_level = 2
    c3_label = "Niveau 2 – Maîtrise partielle (En cours)"
    c3_comment = "Démarche cohérente mais perfectible : les protocoles et étapes d'arbitrage méritent d'être approfondis."
  }
  criteriaTable.push({
    name: "Critère 3 – Maîtrise de la méthode",
    weightPct: 20,
    level: c3_level,
    levelLabel: c3_label,
    score: c3_score,
    maxScore: 20,
    comment: c3_comment
  })

  // CRITÈRE 4 – MAÎTRISE DES LOGICIELS (EXCEL) & OUTILS NUMÉRIQUES (20 %)
  const q4 = 0.40 * r_concept + 0.35 * r_software + 0.25 * r_tech
  const c4_score = Math.min(20.0, Math.round(20.0 * q4 * 10) / 10)
  const c4_ratio = c4_score / 20.0
  let c4_level = 1
  let c4_label = "Niveau 1 – Maîtrise insuffisante (Amorcée)"
  let c4_comment = `Maîtrise logicielle/Excel initiale (${matchedSoftwareTerms.length} outil(s) repéré(s)). Détailler les fonctionnalités (Excel, Power Query, formules, capteurs).`
  if (c4_ratio >= 0.85) {
    c4_level = 4
    c4_label = "Niveau 4 – Maîtrise excellente"
    c4_comment = `Excellente maîtrise des logiciels et outils numériques (${matchedSoftwareTerms.slice(0, 4).join(', ')}${hasExcelFormulas ? ', formules Excel' : ''}) : structuration fiable et automatisée.`
  } else if (c4_ratio >= 0.70) {
    c4_level = 3
    c4_label = "Niveau 3 – Maîtrise satisfaisante"
    c4_comment = `Bonne maîtrise des logiciels (${matchedSoftwareTerms.slice(0, 3).join(', ') || 'outils terrain'}) et des traitements numériques attendus.`
  } else if (c4_ratio >= 0.50) {
    c4_level = 2
    c4_label = "Niveau 2 – Maîtrise partielle (En cours)"
    c4_comment = "Outils identifiés mais la maîtrise technique (formules Excel, Power Query, formats, fréquences Hz) mérite d'être approfondie."
  }
  criteriaTable.push({
    name: "Critère 4 – Maîtrise des logiciels (Excel) & outils numériques",
    weightPct: 20,
    level: c4_level,
    levelLabel: c4_label,
    score: c4_score,
    maxScore: 20,
    comment: c4_comment
  })

  // CRITÈRE 5 – INTERPRÉTATION DES DONNÉES & PRISE DE DÉCISION (15 %)
  const q5 = 0.35 * r_concept + 0.40 * r_interp + 0.25 * r_pp_metier
  const c5_score = Math.min(15.0, Math.round(15.0 * q5 * 10) / 10)
  const c5_ratio = c5_score / 15.0
  let c5_level = 1
  let c5_label = "Niveau 1 – Maîtrise insuffisante (Amorcée)"
  let c5_comment = `Interprétation des données en amorce (${matchedInterpTerms.length} marqueur(s) d'analyse). ${rubric.requiresLimits && !hasLimits ? 'Limites de mesure non abordées.' : 'Traduire les chiffres en décisions concrètes pour le préparateur physique.'}`
  if (c5_ratio >= 0.85) {
    c5_level = 4
    c5_label = "Niveau 4 – Maîtrise excellente"
    c5_comment = `Excellente interprétation des données pour un préparateur physique : croisement pertinent, décisions argumentées${hasLimits ? ' et recul critique sur les limites' : ''}.`
  } else if (c5_ratio >= 0.70) {
    c5_level = 3
    c5_label = "Niveau 3 – Maîtrise satisfaisante"
    c5_comment = `Bonne interprétation des données terrain${hasDataInterpretation ? ' avec orientation décisionnelle claire' : ''}${rubric.requiresLimits && !hasLimits ? ' (À vérifier : préciser les limites de mesure)' : ''}.`
  } else if (c5_ratio >= 0.50) {
    c5_level = 2
    c5_label = "Niveau 2 – Maîtrise partielle (En cours)"
    c5_comment = `Interprétation partielle : relier davantage les indicateurs chiffrés aux ajustements d'entraînement${hasLimits ? '' : ' et mentionner les limites d\'interprétation'}.`
  }
  criteriaTable.push({
    name: "Critère 5 – Interprétation des données & prise de décision",
    weightPct: 15,
    level: c5_level,
    levelLabel: c5_label,
    score: c5_score,
    maxScore: 15,
    comment: c5_comment
  })

  // CRITÈRE 6 – QUALITÉ ET CLARTÉ DE LA PRODUCTION (5 %)
  const q6 = 0.50 * r_depth + 0.30 * r_concept + 0.20 * r_core
  const c6_score = Math.min(5.0, Math.round(5.0 * q6 * 10) / 10)
  const c6_ratio = c6_score / 5.0
  let c6_level = 1
  let c6_label = "Niveau 1 – Maîtrise insuffisante (Amorcée)"
  let c6_comment = "Document minimal, manque de lisibilité et de structuration visuelle."
  if (c6_ratio >= 0.85) {
    c6_level = 4
    c6_label = "Niveau 4 – Maîtrise excellente"
    c6_comment = "Structure professionnelle soignée, hiérarchie visuelle irréprochable prête pour transmission au staff."
  } else if (c6_ratio >= 0.70) {
    c6_level = 3
    c6_label = "Niveau 3 – Maîtrise satisfaisante"
    c6_comment = "Bonne lisibilité globale, document clair, bien organisé et exploitable."
  } else if (c6_ratio >= 0.50) {
    c6_level = 2
    c6_label = "Niveau 2 – Maîtrise partielle (En cours)"
    c6_comment = "Document lisible et compréhensible, structure générale correcte."
  }
  criteriaTable.push({
    name: "Critère 6 – Qualité et clarté de la production",
    weightPct: 5,
    level: c6_level,
    levelLabel: c6_label,
    score: c6_score,
    maxScore: 5,
    comment: c6_comment
  })

  const totalPoints100 = Math.round(criteriaTable.reduce((acc, c) => acc + c.score, 0) * 10) / 10
  const suggestedScore = Math.round((totalPoints100 / 5) * 10) / 10

  const matchedLabels = matchedClusters.map(c => c.label)
  const missingLabels = missingClusters.map(c => c.label)

  let summary = ''
  let strengths: string[] = []
  let improvements: string[] = []
  let nextSteps: string[] = []

  if (suggestedScore >= 16.0) {
    summary = `🌟 Devoir remarquable et d'une grande rigueur professionnelle pour ${rubric.title} (${suggestedScore}/20). L'analyse critique et les choix technologiques sont d'un excellent niveau académique et opérationnel.`
    strengths = [
      `Validation de ${matchedClusters.length}/${totalClusters} composantes clés : ${matchedLabels.slice(0, 3).join(', ')}${matchedLabels.length > 3 ? ' et autres' : ''}.`,
      "Rigueur dans la sélection des outils et l'argumentation physiologique.",
      "Livrable propre et directement exploitable par le staff technique."
    ]
    improvements = missingLabels.length > 0 ? [
      `Affiner encore la précision sur : ${missingLabels.slice(0, 2).join(', ')}.`,
      "Consolider le croisement longitudinal avec les autres indicateurs de charge."
    ] : [
      "Poursuivre cette même rigueur méthodologique dans la mission finale intégratrice.",
      "Enrichir avec des retours d'expérience vécus de club."
    ]
    nextSteps = [
      "Intégrer ces protocoles dans votre boîte à outils décisionnelle personnelle.",
      "Partager cette méthodologie avec le staff technique en situation réelle."
    ]
  } else if (suggestedScore >= 13.0) {
    summary = `✅ Travail satisfaisant et opérationnel pour ${rubric.title} (${suggestedScore}/20). La démarche professionnelle est maîtrisée, le vocabulaire est pertinent et les arbitrages répondent aux exigences de terrain.`
    strengths = [
      `Bonne couverture des attendus (${matchedClusters.length}/${totalClusters} composantes identifiées) : ${matchedLabels.slice(0, 3).join(', ')}.`,
      "Choix technologiques adaptés aux contraintes des athlètes.",
      "Document lisible et cohérent."
    ]
    improvements = missingLabels.length > 0 ? [
      `Compléter les composantes suivantes : ${missingLabels.slice(0, 3).join(', ')}.`,
      "Expliciter davantage les limites métrologiques et les dérives de mesure."
    ] : [
      "Affiner la distinction entre mesure directe et indice dérivé d'algorithme.",
      "Préciser les fréquences d'échantillonnage (Hz) et protocoles d'étalonnage."
    ]
    nextSteps = [
      "Compléter les fiches protocolaires pour transmission aux entraîneurs.",
      "Consolider le reporting vers le tableau de bord de charge."
    ]
  } else if (suggestedScore >= 10.0) {
    summary = `⏳ Travail en cours d'acquisition pour ${rubric.title} (${suggestedScore}/20). Les démarches et outils proposés sont cohérents, mais l'analyse technique et le recul critique méritent d'être approfondis.`
    strengths = [
      `${matchedClusters.length}/${totalClusters} composante(s) traitée(s) : ${matchedLabels.slice(0, 2).join(', ')}.`,
      "Compréhension générale de la problématique athlétique abordée."
    ]
    improvements = [
      missingLabels.length > 0 ? `Traiter impérativement : ${missingLabels.slice(0, 3).join(', ')}.` : "Développer l'argumentation scientifique.",
      "Développer systématiquement une justification physiologique pour chaque choix d'outil.",
      "Préciser les protocoles de passation et les conditions de validité des mesures."
    ]
    nextSteps = [
      "Relire attentivement les consignes détaillées de l'exercice.",
      "Compléter le travail en intégrant les composantes manquantes avant réévaluation."
    ]
  } else {
    summary = `⚠️ Travail amorcé pour ${rubric.title} (${suggestedScore}/20). Le document déposé aborde le thème mais reste trop succinct ou incomplet pour valider l'ensemble des compétences visées.`
    strengths = [
      matchedClusters.length > 0 ? `Début de réflexion amorcé sur : ${matchedLabels.slice(0, 2).join(', ')}.` : "Dépôt effectif enregistré.",
      "Volonté d'aborder les outils numériques de préparation physique."
    ]
    improvements = [
      `Traiter l'ensemble des ${totalClusters} composantes requises : ${missingLabels.slice(0, 3).join(', ')}.`,
      "Étoffer le contenu rédactionnel et les justifications physiologiques.",
      "Consulter les ressources et documents modèles sur la plateforme."
    ]
    nextSteps = [
      "Consulter le module théorique correspondant sur la plateforme.",
      "Compléter et ré-enrichir le livrable avant de le soumettre à nouveau."
    ]
  }

  if (needsTeacherVisualCheck) {
    improvements.unshift("À vérifier par l'enseignant : le fichier (tableur ou PDF) contient peu de texte brut extractible ; des graphiques, formules ou visuels non lus par l'IA peuvent mériter des points complémentaires.")
  }

  return {
    status: 'analyzed',
    suggestedScore,
    maxScore: 20,
    totalPoints100: Number(totalPoints100.toFixed(1)),
    criteriaTable,
    summary,
    strengths,
    improvements,
    nextSteps,
    detailedFeedback: summary,
    correctedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
    modelUsed: 'Évaluateur Pédagogique IA (HECh Sport Sciences — Grille 6 Critères v3.1 — Lecture des Consignes & Réponses Réelles)'
  }
}

export const userStore = {
  get users() { return state.users },
  get currentUser() { return state.currentUser },
  get progress() { return state.progress },
  get submissions() { return state.submissions },
  get submittedFiles() { return state.submittedFiles },
  get quizAttempts() { return state.quizAttempts },
  get exerciseFeedbacks() { return state.exerciseFeedbacks },
  get deadlines() { return state.deadlines },
  get evaluations() { return state.evaluations },
  get driveWebhook() { return state.driveWebhook },

  syncFromStorage() {
    state.deletedUsers = getStorage(STORAGE_KEY_DELETED_USERS, [])
    state.adminPinHash = getStorage(STORAGE_KEY_ADMIN_PIN, '546e8e7d7e5fa8e5a531213806ba7fa4067c4890ee40442649f4f64147b39deb')

    // Protection essentielle : les 6 étudiants officiels ne doivent JAMAIS figurer dans deletedUsers
    const officialEmails = INITIAL_REAL_USERS.map(u => (u.email || '').toLowerCase().trim())
    state.deletedUsers = (state.deletedUsers || []).filter(em => !officialEmails.includes((em || '').toLowerCase().trim()))
    setStorage(STORAGE_KEY_DELETED_USERS, state.deletedUsers)

    const demoEmails = [
      'antoine.mercier@student.hech.be',
      'camille.lemoine@student.hech.be',
      'lucas.dumont@student.hech.be',
      'emma.rousseau@student.hech.be'
    ]
    const rawUsers = getStorage(STORAGE_KEY_USERS, DEFAULT_USERS)
    state.users = (rawUsers || []).filter(u => 
      u && 
      u.email && 
      !demoEmails.includes(u.email.toLowerCase().trim()) &&
      !state.deletedUsers.includes(u.email.toLowerCase().trim())
    )

    // Migration des mots de passe en clair éventuellement présents dans localStorage vers SHA-256
    state.users.forEach(u => {
      if (u.password && !u.passwordHash) {
        u.passwordHash = sha256Sync(u.password.trim())
      }
      if (u.password) {
        delete u.password
      }
    })

    // Fusion automatique des étudiants officiels et initialisation de leurs mots de passe hachés par défaut
    INITIAL_REAL_USERS.forEach(ru => {
      const em = (ru.email || '').trim().toLowerCase()
      if (state.deletedUsers.includes(em)) return
      const existing = state.users.find(u => (u?.email || '').trim().toLowerCase() === em)
      if (!existing) {
        state.users.push({ ...ru, passwordHash: ru.passwordHash || DEFAULT_STUDENT_PASS_HASH })
      } else {
        if (!existing.passwordHash) existing.passwordHash = ru.passwordHash || DEFAULT_STUDENT_PASS_HASH
        delete existing.password
        existing.passwordSet = true
        if (ru.aliases && (!existing.aliases || (existing as any).aliases.length === 0)) {
          (existing as any).aliases = ru.aliases
        }
      }
    })
    setStorage(STORAGE_KEY_USERS, state.users)

    state.currentUser = getStorage(STORAGE_KEY_CURRENT, null)
    if (state.currentUser && (
      demoEmails.includes((state.currentUser.email || '').toLowerCase().trim()) || 
      state.deletedUsers.includes((state.currentUser.email || '').toLowerCase().trim())
    )) {
      state.currentUser = null
      if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY_CURRENT)
    }

    // 1. Progression (fusionne les modules validés)
    const localProgress = getStorage<Record<string, string[]>>(STORAGE_KEY_PROGRESS, {})
    const mergedProgress: Record<string, string[]> = { ...INITIAL_REAL_PROGRESS, ...localProgress }
    Object.keys(INITIAL_REAL_PROGRESS).forEach(email => {
      const initMods = INITIAL_REAL_PROGRESS[email] || []
      const currMods = mergedProgress[email] || []
      mergedProgress[email] = Array.from(new Set([...initMods, ...currMods]))
    })
    state.progress = mergedProgress
    setStorage(STORAGE_KEY_PROGRESS, state.progress)

    state.submissions = getStorage(STORAGE_KEY_SUBMISSIONS, [])
    state.submittedFiles = getStorage(STORAGE_KEY_FILES, [])

    // Fusion et initialisation automatique des devoirs et fichiers réels certifiés (sauf si purgés par l'admin)
    const placeholdersPurged = typeof window !== 'undefined' && localStorage.getItem('hech_prepa_purged_placeholders_v1') === 'true'
    let filesChanged = false
    if (!placeholdersPurged) {
      INITIAL_REAL_FILES.forEach(rf => {
      if (!rf || !rf.userEmail || !rf.exerciseId) return
      const em = rf.userEmail.trim().toLowerCase()
      if (state.deletedUsers.includes(em)) return
      const existingIdx = state.submittedFiles.findIndex(f => 
        f && f.userEmail && f.userEmail.trim().toLowerCase() === em && f.exerciseId === rf.exerciseId
      )
      if (existingIdx === -1) {
        const clone = { ...rf }
        if (!clone.aiCorrection && clone.extractedText) {
          clone.aiCorrection = generateCriteriaBasedAiCorrection(clone, clone.extractedText, '')
        }
        state.submittedFiles.push(clone)
        filesChanged = true
      } else {
        const existing = state.submittedFiles[existingIdx]
        if (!existing.extractedText && rf.extractedText) {
          existing.extractedText = rf.extractedText
          filesChanged = true
        }
        if (!existing.aiCorrection && rf.aiCorrection) {
          existing.aiCorrection = rf.aiCorrection
          filesChanged = true
        }
        if (!existing.formattedFileName && rf.formattedFileName) {
          existing.formattedFileName = rf.formattedFileName
          filesChanged = true
        }
        if (!existing.fileSize && rf.fileSize) {
          existing.fileSize = rf.fileSize
          filesChanged = true
        }
      }
      })
    }

    // Recalcul objectif automatique et précis de tous les devoirs avec la grille v3.1
    state.submittedFiles.forEach(f => {
      if (!f.aiCorrection || !f.aiCorrection.modelUsed?.includes('v3.1')) {
        f.aiCorrection = generateCriteriaBasedAiCorrection(f, f.extractedText || '', '')
        filesChanged = true
      }
    })
    if (filesChanged) {
      setStorage(STORAGE_KEY_FILES, state.submittedFiles)
    }

    // Fusion automatique des soumissions textuelles certifiées
    let subsChanged = false
    INITIAL_REAL_SUBMISSIONS.forEach(rs => {
      if (!rs || !rs.userEmail || !rs.exerciseId) return
      const em = rs.userEmail.trim().toLowerCase()
      if (state.deletedUsers.includes(em)) return
      const existing = state.submissions.find(s => 
        s && s.userEmail && s.userEmail.trim().toLowerCase() === em && s.exerciseId === rs.exerciseId
      )
      if (!existing) {
        state.submissions.push({ ...rs })
        subsChanged = true
      }
    })
    if (subsChanged) {
      setStorage(STORAGE_KEY_SUBMISSIONS, state.submissions)
    }

    // Fusion automatique des tentatives de quiz certifiées
    state.quizAttempts = getStorage(STORAGE_KEY_QUIZZES, [])
    let quizChanged = false
    INITIAL_REAL_QUIZZES.forEach(rq => {
      if (!rq || !rq.userEmail || !rq.moduleId) return
      const em = rq.userEmail.trim().toLowerCase()
      if (state.deletedUsers.includes(em)) return
      const existing = state.quizAttempts.find(q => 
        q && q.userEmail && q.userEmail.trim().toLowerCase() === em && 
        (isQuizMatch(q.moduleId, rq.moduleId) || q.id === rq.id)
      )
      if (!existing) {
        state.quizAttempts.push({ ...rq })
        quizChanged = true
      }
    })
    if (quizChanged) {
      setStorage(STORAGE_KEY_QUIZZES, state.quizAttempts)
    }

    // Mise à jour de la progression des étudiants (support tableau ou objet)
    state.submittedFiles.forEach(f => {
      if (f && f.userEmail && f.exerciseId) {
        const em = f.userEmail.trim().toLowerCase()
        const p = state.progress[em]
        if (!p) {
          state.progress[em] = [f.exerciseId]
        } else if (Array.isArray(p)) {
          if (!p.includes(f.exerciseId)) p.push(f.exerciseId)
        } else if (typeof p === 'object') {
          (p as any)[f.exerciseId] = true
        }
      }
    })
    setStorage(STORAGE_KEY_PROGRESS, state.progress)

    state.exerciseFeedbacks = getStorage(STORAGE_KEY_EXERCISE_FEEDBACKS, [])
    state.deadlines = getStorage(STORAGE_KEY_DEADLINES, {})
    state.evaluations = getStorage(STORAGE_KEY_EVALUATIONS, {})

    // Hydratation asynchrone des fichiers binaires depuis IndexedDB
    if (typeof window !== 'undefined') {
      getAllFilesFromIndexedDb().then(idbFiles => {
        if (idbFiles && idbFiles.length > 0) {
          idbFiles.forEach(idf => {
            const existing = state.submittedFiles.find(f => f.id === idf.id)
            if (existing) {
              if (!existing.dataUrl && idf.dataUrl) {
                existing.dataUrl = idf.dataUrl
              }
              if (!(existing as any).extractedText && idf.extractedText) {
                (existing as any).extractedText = idf.extractedText
              }
            } else {
              state.submittedFiles.push(idf)
            }
          })
        }
      }).catch(() => {})
    }
  },

  forceRestoreCertifiedData() {
    state.deletedUsers = []
    setStorage(STORAGE_KEY_DELETED_USERS, [])

    // 1. Utilisateurs officiels complets avec mot de passe haché
    state.users = INITIAL_REAL_USERS.map(u => ({
      ...u,
      passwordHash: u.passwordHash || DEFAULT_STUDENT_PASS_HASH,
      passwordSet: true
    }))
    setStorage(STORAGE_KEY_USERS, state.users)

    // 2. Fichiers réels certifiés (37 devoirs avec texte extrait et correction IA)
    state.submittedFiles = INITIAL_REAL_FILES.map(rf => {
      const clone = { ...rf }
      if (!clone.aiCorrection && clone.extractedText) {
        clone.aiCorrection = generateCriteriaBasedAiCorrection(clone, clone.extractedText, '')
      }
      return clone
    })
    setStorage(STORAGE_KEY_FILES, state.submittedFiles)

    // 3. Soumissions textuelles
    state.submissions = INITIAL_REAL_SUBMISSIONS.map(s => ({ ...s }))
    setStorage(STORAGE_KEY_SUBMISSIONS, state.submissions)

    // 4. Tentatives de quiz en ligne (30 tentatives)
    state.quizAttempts = INITIAL_REAL_QUIZZES.map(q => ({ ...q }))
    setStorage(STORAGE_KEY_QUIZZES, state.quizAttempts)

    // 5. Progression officielle
    state.progress = { ...INITIAL_REAL_PROGRESS }
    state.submittedFiles.forEach(f => {
      if (f && f.userEmail && f.exerciseId) {
        const em = f.userEmail.trim().toLowerCase()
        const p = state.progress[em]
        if (!p) {
          state.progress[em] = [f.exerciseId]
        } else if (Array.isArray(p)) {
          if (!p.includes(f.exerciseId)) p.push(f.exerciseId)
        } else if (typeof p === 'object') {
          (p as any)[f.exerciseId] = true
        }
      }
    })
    setStorage(STORAGE_KEY_PROGRESS, state.progress)

    if (typeof window !== 'undefined') {
      localStorage.setItem('hech_prepa_data_seed_v4', 'true')
    }

    return {
      success: true,
      studentsCount: state.users.length,
      filesCount: state.submittedFiles.length,
      quizzesCount: state.quizAttempts.length
    }
  },

  resetAllStudents() {
    state.users = []
    state.submissions = []
    state.submittedFiles = []
    state.quizAttempts = []
    state.exerciseFeedbacks = []
    state.progress = {}
    state.evaluations = {}
    state.currentUser = null
    if (typeof window !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY_USERS)
      localStorage.removeItem(STORAGE_KEY_SUBMISSIONS)
      localStorage.removeItem(STORAGE_KEY_FILES)
      localStorage.removeItem(STORAGE_KEY_QUIZZES)
      localStorage.removeItem(STORAGE_KEY_EXERCISE_FEEDBACKS)
      localStorage.removeItem(STORAGE_KEY_PROGRESS)
      localStorage.removeItem(STORAGE_KEY_CURRENT)
      localStorage.removeItem(STORAGE_KEY_EVALUATIONS)
      localStorage.removeItem('hech_prepa_cloud_url')
      localStorage.removeItem('hech_prepa_drive_webhook')
      localStorage.setItem('hech_prepa_purged_m1_v2', 'true')
    }
    return { success: true, message: "La liste des préparateurs physiques a été réinitialisée à 0." }
  },

  checkStudentStatus(email: string): { exists: boolean; passwordSet: boolean; user?: User; name?: string } {
    const cleanEmail = (email || '').trim().toLowerCase()
    const u = findUserByQuery(cleanEmail)
    if (!u) return { exists: false, passwordSet: false }
    return {
      exists: true,
      passwordSet: !!(u.passwordSet && (u.passwordHash || u.password)),
      user: u,
      name: `${u.firstName} ${u.lastName}`
    }
  },

  importSingleStudent(user: User) {
    if (!user || !user.email) return
    const cleanEmail = user.email.toLowerCase().trim()
    if (state.deletedUsers && state.deletedUsers.includes(cleanEmail)) return
    const idx = state.users.findIndex(u => (u?.email || '').toLowerCase().trim() === cleanEmail)
    const remoteHash = (user.passwordHash && /^[a-f0-9]{64}$/i.test(user.passwordHash))
      ? user.passwordHash.toLowerCase()
      : (user.password ? sha256Sync(user.password.trim()) : '')
    const newPassSet = user.passwordSet === true || !!remoteHash
    const { password: _drop, ...safeRemote } = user
    if (idx >= 0) {
      const existing = state.users[idx]
      const finalHash = remoteHash || existing.passwordHash || (existing.password ? sha256Sync(existing.password.trim()) : '')
      const finalPasswordSet = (existing.passwordSet === true) || newPassSet || !!finalHash
      state.users[idx] = { ...existing, ...safeRemote, passwordHash: finalHash, passwordSet: finalPasswordSet }
      delete state.users[idx].password
    } else {
      state.users.push({ ...safeRemote, passwordHash: remoteHash, passwordSet: newPassSet })
    }
    setStorage(STORAGE_KEY_USERS, state.users)
  },

  async findOrFetchStudent(email: string, forceRemote = false): Promise<User | null> {
    const cleanEmail = (email || '').toLowerCase().trim()
    if (!cleanEmail) return null
    if (!forceRemote) {
      const local = findUserByQuery(cleanEmail)
      if (local && local.passwordSet) return local
    }

    // Recherche distante dans le Cloud (Google Apps Script)
    const remote = await cloudSync.fetchStudent(cleanEmail)
    if (remote) {
      this.importSingleStudent(remote)
      return remote
    }
    const fallbackLocal = findUserByQuery(cleanEmail)
    return fallbackLocal || null
  },

  claimPendingQuizzes(user: User) {
    if (typeof window === 'undefined' || !user || !user.email) return
    const pending = getStorage<QuizAttempt[]>(STORAGE_KEY_PENDING_QUIZZES, [])
    if (!Array.isArray(pending) || pending.length === 0) return

    const cleanEmail = user.email.trim().toLowerCase()
    const fullName = `${user.firstName} ${user.lastName}`.trim()
    let updated = false

    pending.forEach(pq => {
      const existing = state.quizAttempts.find(q => q.id === pq.id)
      if (existing) {
        existing.userId = user.id
        existing.userName = fullName
        existing.userEmail = cleanEmail
      } else {
        const claimed: QuizAttempt = {
          ...pq,
          userId: user.id,
          userName: fullName,
          userEmail: cleanEmail
        }
        state.quizAttempts.push(claimed)
      }
      this.markCompleted(pq.moduleId, cleanEmail)
      cloudSync.pushQuizAttempt({
        ...pq,
        userId: user.id,
        userName: fullName,
        userEmail: cleanEmail
      }).catch(() => {})
      updated = true
    })

    if (updated) {
      setStorage(STORAGE_KEY_QUIZZES, state.quizAttempts)
    }
    localStorage.removeItem(STORAGE_KEY_PENDING_QUIZZES)
  },

  register(firstName: string, lastName: string, email: string): { success: boolean; user?: User; message?: string } {
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !firstName.trim() || !lastName.trim()) {
      return { success: false, message: 'Tous les champs sont obligatoires.' }
    }
    let u = state.users.find(x => (x?.email || '').toLowerCase().trim() === cleanEmail)
    if (!u) {
      u = {
        id: 'usr-' + Date.now(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: cleanEmail,
        role: 'student',
        registeredAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
        status: 'active',
        passwordSet: false,
        recoveryCode: Math.random().toString(36).substring(2, 8).toUpperCase()
      }
      state.users.push(u)
      setStorage(STORAGE_KEY_USERS, state.users)
      // Synchronisation immédiate vers le Cloud
      cloudSync.pushStudent(u).catch(() => {})
    }
    state.currentUser = u
    setStorage(STORAGE_KEY_CURRENT, u)
    this.claimPendingQuizzes(u)
    return { success: true, user: u }
  },

  login(email: string): { success: boolean; user?: User; message?: string } {
    const cleanEmail = email.trim().toLowerCase()
    const u = findUserByQuery(cleanEmail)
    if (!u) {
      return { success: false, message: 'Adresse email non trouvée. Veuillez vous inscrire.' }
    }
    state.currentUser = u
    setStorage(STORAGE_KEY_CURRENT, u)
    this.claimPendingQuizzes(u)
    this.syncWithCloud().catch(() => {})
    return { success: true, user: u }
  },

  loginStudentWithPassword(email: string, password?: string) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const user = findUserByQuery(cleanEmail)
    if (!user) {
      return { success: false, message: "Adresse email non reconnue." }
    }
    if (user.status === 'archived') {
      return { success: false, message: "Ce compte étudiant est archivé. Veuillez contacter l'enseignant." }
    }

    const enteredPass = (password || '').trim()

    if (!user.passwordSet && !enteredPass && !user.passwordHash && !user.password) {
      return {
        success: false,
        requireInitialPassword: true,
        user,
        message: "Première connexion détectée : vous devez définir votre mot de passe personnel."
      }
    }

    // Vérification cryptographique SHA-256 (avec migration transparente d'éventuels anciens mots de passe)
    if (!verifyUserPassword(enteredPass, user)) {
      return {
        success: false,
        message: "Mot de passe incorrect. Vérifiez votre saisie ou utilisez « Mot de passe oublié »."
      }
    }

    user.passwordSet = true
    if (!user.passwordHash) user.passwordHash = DEFAULT_STUDENT_PASS_HASH
    delete user.password
    setStorage(STORAGE_KEY_USERS, state.users)

    state.currentUser = user
    setStorage(STORAGE_KEY_CURRENT, state.currentUser)
    this.claimPendingQuizzes(user)
    return { success: true, user, message: "Connexion réussie !" }
  },

  setInitialPassword(email: string, newPass: string, confirmPass: string) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const user = findUserByQuery(cleanEmail)
    if (!user) return { success: false, message: "Étudiant non trouvé." }

    const p = (newPass || '').trim()
    if (p.length < 4) {
      return { success: false, message: "Le mot de passe doit comporter au moins 4 caractères." }
    }
    if (p !== (confirmPass || '').trim()) {
      return { success: false, message: "Les deux mots de passe ne correspondent pas." }
    }

    user.passwordHash = sha256Sync(p)
    delete user.password
    user.passwordSet = true
    user.recoveryCode = undefined
    state.currentUser = user

    setStorage(STORAGE_KEY_USERS, state.users)
    setStorage(STORAGE_KEY_CURRENT, state.currentUser)
    this.claimPendingQuizzes(user)
    try { cloudSync.pushUpdateStudent(user) } catch (e) {}
    try { this.syncWithCloud().catch(() => {}) } catch (e) {}
    return { success: true, user, message: "Votre mot de passe a été défini avec succès. Bienvenue !" }
  },

  changeStudentPassword(email: string, oldPass: string, newPass: string, confirmPass: string) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const user = findUserByQuery(cleanEmail)
    if (!user) return { success: false, message: "Étudiant non trouvé." }

    const oldClean = (oldPass || '').trim()
    const isAdminPin = constantTimeEqual(sha256Sync(oldClean.toLowerCase().replace(/\s+/g, '')), ADMIN_PIN_HASH)
    if ((user.passwordHash || user.password) && !verifyUserPassword(oldClean, user) && !isAdminPin) {
      return { success: false, message: "L'ancien mot de passe est incorrect." }
    }

    const p = (newPass || '').trim()
    if (p.length < 4) {
      return { success: false, message: "Le nouveau mot de passe doit comporter au moins 4 caractères." }
    }
    if (p !== (confirmPass || '').trim()) {
      return { success: false, message: "La confirmation ne correspond pas au nouveau mot de passe." }
    }

    user.passwordHash = sha256Sync(p)
    delete user.password
    user.passwordSet = true
    setStorage(STORAGE_KEY_USERS, state.users)
    if (state.currentUser?.email === cleanEmail) {
      state.currentUser = user
      setStorage(STORAGE_KEY_CURRENT, state.currentUser)
    }
    try { cloudSync.pushUpdateStudent(user) } catch (e) {}
    try { this.syncWithCloud().catch(() => {}) } catch (e) {}
    return { success: true, message: "Votre mot de passe a été modifié avec succès." }
  },

  requestPasswordRecovery(email: string) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const user = findUserByQuery(cleanEmail)
    if (!user) {
      return { success: false, message: "Aucun compte étudiant trouvé avec cette adresse email." }
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString()
    user.recoveryCode = code
    setStorage(STORAGE_KEY_USERS, state.users)

    return {
      success: true,
      code,
      email: user.email,
      message: `Un code de vérification à 6 chiffres a été généré pour ${user.firstName} ${user.lastName}.`
    }
  },

  resetStudentPasswordWithCode(email: string, code: string, newPass: string, confirmPass: string) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const user = findUserByQuery(cleanEmail)
    if (!user) return { success: false, message: "Étudiant non trouvé." }

    const cleanCode = (code || '').trim()
    const isMasterCode = constantTimeEqual(sha256Sync(cleanCode.toLowerCase().replace(/\s+/g, '')), ADMIN_PIN_HASH)
    if (!isMasterCode && (!user.recoveryCode || user.recoveryCode !== cleanCode)) {
      return { success: false, message: "Code de vérification invalide ou expiré." }
    }

    const p = (newPass || '').trim()
    if (p.length < 4) {
      return { success: false, message: "Le nouveau mot de passe doit comporter au moins 4 caractères." }
    }
    if (p !== (confirmPass || '').trim()) {
      return { success: false, message: "Les mots de passe ne correspondent pas." }
    }

    user.passwordHash = sha256Sync(p)
    delete user.password
    user.passwordSet = true
    user.recoveryCode = undefined
    setStorage(STORAGE_KEY_USERS, state.users)
    try { cloudSync.pushUpdateStudent(user) } catch (e) {}
    return { success: true, message: "Votre mot de passe a été réinitialisé avec succès. Vous pouvez maintenant vous connecter." }
  },

  resetPasswordWithCode(email: string, code: string, newPass: string, confirmPass: string) {
    return this.resetStudentPasswordWithCode(email, code, newPass, confirmPass)
  },

  adminResetStudentPassword(email: string, newTempPass?: string) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const user = findUserByQuery(cleanEmail)
    if (!user) return { success: false, message: "Étudiant non trouvé." }

    const temp = newTempPass?.trim() || 'etudiant2026'
    user.passwordHash = sha256Sync(temp)
    delete user.password
    user.passwordSet = false // Oblige l'étudiant à reconfigurer son mot de passe
    user.recoveryCode = undefined

    setStorage(STORAGE_KEY_USERS, state.users)
    try { cloudSync.pushUpdateStudent(user) } catch (e) {}
    try { this.syncWithCloud().catch(() => {}) } catch (e) {}
    return {
      success: true,
      temporaryPassword: temp,
      message: `Le mot de passe de ${user.firstName} ${user.lastName} a été réinitialisé (en attente de reconfiguration par l'étudiant).`
    }
  },

  logout() {
    state.currentUser = null
    if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY_CURRENT)
  },

  deleteStudent(email: string) {
    const cleanEmail = (email || '').toLowerCase().trim()
    if (!cleanEmail) return { success: false, message: 'Email manquant.' }

    // 1. Ajouter à la liste d'exclusion (blacklist locale)
    if (!state.deletedUsers) state.deletedUsers = []
    if (!state.deletedUsers.includes(cleanEmail)) {
      state.deletedUsers.push(cleanEmail)
      setStorage(STORAGE_KEY_DELETED_USERS, state.deletedUsers)
    }

    // 2. Supprimer de l'état local
    state.users = state.users.filter(u => (u?.email || '').toLowerCase().trim() !== cleanEmail)
    state.submittedFiles = state.submittedFiles.filter(f => (f?.userEmail || '').toLowerCase().trim() !== cleanEmail)
    state.submissions = state.submissions.filter(s => (s?.userEmail || '').toLowerCase().trim() !== cleanEmail)
    state.quizAttempts = state.quizAttempts.filter(q => (q?.userEmail || '').toLowerCase().trim() !== cleanEmail)
    state.exerciseFeedbacks = state.exerciseFeedbacks.filter(f => (f?.userEmail || '').toLowerCase().trim() !== cleanEmail)
    delete state.progress[cleanEmail]

    if (state.currentUser && (state.currentUser.email || '').toLowerCase().trim() === cleanEmail) {
      state.currentUser = null
      if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY_CURRENT)
    }

    // 3. Sauvegarder dans le localStorage
    setStorage(STORAGE_KEY_USERS, state.users)
    setStorage(STORAGE_KEY_FILES, state.submittedFiles)
    setStorage(STORAGE_KEY_SUBMISSIONS, state.submissions)
    setStorage(STORAGE_KEY_QUIZZES, state.quizAttempts)
    setStorage(STORAGE_KEY_EXERCISE_FEEDBACKS, state.exerciseFeedbacks)
    setStorage(STORAGE_KEY_PROGRESS, state.progress)

    // 4. Propager la suppression vers le Cloud Google Apps Script
    cloudSync.deleteStudent(cleanEmail).catch(err => {
      console.warn('Erreur lors de la suppression Cloud:', err)
    })

    return { success: true, message: `L'étudiant ${cleanEmail} a été supprimé avec succès.` }
  },

  verifyAdminPin(pin: string): boolean {
    if (!pin || typeof pin !== 'string') return false
    const cleanPin = pin.trim().toLowerCase().replace(/\s+/g, '')
    if (!cleanPin) return false
    const pinHash = sha256Sync(cleanPin)

    // Mot de passe enseignant officiel vérifié par SHA-256 à temps constant
    if (constantTimeEqual(pinHash, ADMIN_PIN_HASH)) {
      this.clearAdminLockout()
      return true
    }

    // PIN personnalisé éventuel configuré dans les paramètres admin
    const customPin = (state.adminPinHash || '').trim().toLowerCase()
    if (customPin && customPin !== ADMIN_PIN_HASH) {
      if (constantTimeEqual(pinHash, customPin) || constantTimeEqual(cleanPin, customPin)) {
        this.clearAdminLockout()
        return true
      }
    }
    return false
  },

  sanitizeDocxHtml(rawHtml: string): string {
    if (!rawHtml || typeof rawHtml !== 'string') return ''
    if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
      // Nettoyage strict en environnement SSR / Node.js
      return rawHtml
        .replace(/<\s*(script|style|iframe|object|embed|applet|form|input|button|meta|link|base|svg|math)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
        .replace(/<\s*(script|style|iframe|object|embed|applet|form|input|button|meta|link|base|svg|math)[^>]*\/?>/gi, '')
        .replace(/\son[a-z0-9_-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/(href|src|action|xlink:href)\s*=\s*(['"]?)\s*(javascript|vbscript|data:(?!image\/))[^'">\s]*\2/gi, '$1="#"')
    }

    try {
      const parser = new DOMParser()
      const doc = parser.parseFromString(rawHtml, 'text/html')
      const allowedTags = new Set([
        'p', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
        'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'ul', 'ol', 'li',
        'blockquote', 'pre', 'code', 'br', 'hr', 'span', 'sub', 'sup', 'img', 'div'
      ])
      const allowedAttrs = new Set(['style', 'class', 'colspan', 'rowspan', 'align', 'title', 'src', 'alt', 'width', 'height'])

      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT, null)
      const nodesToRemove: Element[] = []
      let currentNode = walker.nextNode() as Element | null

      while (currentNode) {
        const tag = currentNode.tagName.toLowerCase()
        if (!allowedTags.has(tag)) {
          nodesToRemove.push(currentNode)
        } else {
          const attrs = Array.from(currentNode.attributes)
          for (const attr of attrs) {
            const attrName = attr.name.toLowerCase()
            if (!allowedAttrs.has(attrName) || attrName.startsWith('on')) {
              currentNode.removeAttribute(attr.name)
            } else if (attrName === 'src') {
              const val = attr.value.trim().toLowerCase()
              if (!val.startsWith('data:image/') && !val.startsWith('https://')) {
                currentNode.removeAttribute(attr.name)
              }
            } else if (attrName === 'style') {
              const styleVal = attr.value.toLowerCase()
              if (styleVal.includes('javascript:') || styleVal.includes('expression(') || styleVal.includes('url(') || styleVal.includes('@import')) {
                currentNode.removeAttribute(attr.name)
              }
            }
          }
        }
        currentNode = walker.nextNode() as Element | null
      }

      for (const node of nodesToRemove) {
        const tag = node.tagName.toLowerCase()
        if (['script', 'style', 'iframe', 'object', 'embed', 'form', 'svg', 'math'].includes(tag)) {
          node.remove()
        } else {
          while (node.firstChild) {
            node.parentNode?.insertBefore(node.firstChild, node)
          }
          node.remove()
        }
      }

      return doc.body.innerHTML
    } catch (e) {
      return rawHtml
        .replace(/<\s*(script|style|iframe|object|embed|applet|form|input|button|meta|link|base|svg|math)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
        .replace(/<\s*(script|style|iframe|object|embed|applet|form|input|button|meta|link|base|svg|math)[^>]*\/?>/gi, '')
        .replace(/\son[a-z0-9_-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    }
  },

  clearAdminLockout() {
    if (typeof window === 'undefined') return
    try {
      localStorage.removeItem(STORAGE_KEY_ADMIN_ATTEMPTS)
      localStorage.removeItem(STORAGE_KEY_ADMIN_LOCKOUT)
    } catch (e) {}
  },

  getAdminLockoutRemaining(): number {
    if (typeof window === 'undefined') return 0
    const lockoutUntil = Number(localStorage.getItem(STORAGE_KEY_ADMIN_LOCKOUT) || 0)
    const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000)
    return remaining > 0 ? remaining : 0
  },

  recordAdminAttempt(success: boolean): { allowed: boolean; remainingLockout: number; attempts: number } {
    if (typeof window === 'undefined') return { allowed: true, remainingLockout: 0, attempts: 0 }
    const now = Date.now()
    const lockoutUntil = Number(localStorage.getItem(STORAGE_KEY_ADMIN_LOCKOUT) || 0)
    if (now < lockoutUntil) {
      return { allowed: false, remainingLockout: Math.ceil((lockoutUntil - now) / 1000), attempts: 5 }
    }

    let attempts = Number(localStorage.getItem(STORAGE_KEY_ADMIN_ATTEMPTS) || 0)
    if (success) {
      localStorage.removeItem(STORAGE_KEY_ADMIN_ATTEMPTS)
      localStorage.removeItem(STORAGE_KEY_ADMIN_LOCKOUT)
      return { allowed: true, remainingLockout: 0, attempts: 0 }
    } else {
      attempts++
      localStorage.setItem(STORAGE_KEY_ADMIN_ATTEMPTS, String(attempts))
      if (attempts >= 5) {
        const penaltySeconds = attempts >= 8 ? 120 : 30
        const until = now + (penaltySeconds * 1000)
        localStorage.setItem(STORAGE_KEY_ADMIN_LOCKOUT, String(until))
        return { allowed: false, remainingLockout: penaltySeconds, attempts }
      }
      return { allowed: true, remainingLockout: 0, attempts }
    }
  },

  resetAdminPinToDefault() {
    state.adminPinHash = '546e8e7d7e5fa8e5a531213806ba7fa4067c4890ee40442649f4f64147b39deb'
    setStorage(STORAGE_KEY_ADMIN_PIN, state.adminPinHash)
    this.clearAdminLockout()
    return { success: true, message: 'Mot de passe enseignant réinitialisé par défaut.' }
  },

  updateAdminPin(newPin: string) {
    state.adminPinHash = sha256Sync(newPin.trim())
    setStorage(STORAGE_KEY_ADMIN_PIN, state.adminPinHash)
  },

  getUserSubmission(exerciseId: string, email?: string): string {
    const userEmail = email || state.currentUser?.email
    if (!userEmail) return ''
    const s = state.submissions.find(x => (x?.userEmail || '').toLowerCase() === userEmail.toLowerCase() && x.exerciseId === exerciseId)
    return s ? s.answer : ''
  },

  saveSubmission(exerciseId: string, exerciseTitle: string, answer: string) {
    if (!state.currentUser) return { success: false, message: 'Veuillez vous connecter.' }
    const email = state.currentUser.email
    const existing = state.submissions.find(s => (s?.userEmail || '').toLowerCase() === email.toLowerCase() && s.exerciseId === exerciseId)
    const now = new Date().toISOString().replace('T', ' ').substring(0, 16)
    let subObj: Submission

    if (existing) {
      existing.answer = answer
      existing.submittedAt = now
      subObj = existing
    } else {
      subObj = {
        id: 'sub-' + Date.now(),
        userId: state.currentUser.id,
        userName: `${state.currentUser.firstName} ${state.currentUser.lastName}`,
        userEmail: email,
        exerciseId,
        exerciseTitle,
        answer,
        submittedAt: now
      }
      state.submissions.push(subObj)
    }
    setStorage(STORAGE_KEY_SUBMISSIONS, state.submissions)
    this.markCompleted(exerciseId)
    cloudSync.pushSubmission(subObj).then(ok => {
      if (!ok) enqueuePendingSync('submission', subObj)
    }).catch(() => {
      enqueuePendingSync('submission', subObj)
    })
    return { success: true }
  },

  async uploadStudentFile(exerciseId: string, exerciseTitle: string, file: File): Promise<{ success: boolean; file?: SubmittedFile; message: string }> {
    if (!state.currentUser) return { success: false, message: 'Veuillez vous connecter.' }

    // 1. Contrôle de sécurité : validation de la taille maximale (15 Mo)
    const MAX_FILE_SIZE = 15 * 1024 * 1024
    if (file.size > MAX_FILE_SIZE) {
      return { 
        success: false, 
        message: `Fichier trop volumineux (${(file.size / (1024 * 1024)).toFixed(1)} Mo). La taille maximale autorisée est de 15 Mo.` 
      }
    }

    // 2. Contrôle de sécurité : extension de fichier autorisée (whitelist stricte)
    const rawName = (file.name || '').trim().replace(/[/\\]+/g, '')
    const dotIdx = rawName.lastIndexOf('.')
    const ext = dotIdx > 0 ? rawName.slice(dotIdx).toLowerCase() : ''
    const ALLOWED_EXTENSIONS = ['.xlsx', '.xls', '.docx', '.doc', '.pdf', '.pptx', '.csv', '.txt']
    
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return { 
        success: false, 
        message: `Format de fichier non autorisé (${ext || 'inconnu'}). Formats acceptés : Excel (.xlsx, .xls), Word (.docx, .doc), PDF (.pdf), PowerPoint (.pptx), CSV ou TXT.` 
      }
    }

    // 3. Sanitisation du nom de fichier original (neutralisation des caractères de contrôle et path traversal)
    const sanitizedOriginalName = rawName.replace(/[\x00-\x1f\x7f<>:"|?*]/g, '_').trim()

    const formattedName = formatFileName(
      state.currentUser.lastName,
      state.currentUser.firstName,
      exerciseTitle,
      sanitizedOriginalName
    )

    return new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = async (e) => {
        const dataUrl = (e.target?.result as string) || ''
        const newFile: SubmittedFile = {
          id: 'file-' + Date.now(),
          userId: state.currentUser!.id,
          userName: `${state.currentUser!.firstName} ${state.currentUser!.lastName}`,
          userEmail: state.currentUser!.email,
          exerciseId,
          exerciseTitle,
          originalFileName: sanitizedOriginalName,
          formattedFileName: formattedName,
          fileType: file.type || 'application/octet-stream',
          fileSize: file.size,
          dataUrl,
          submittedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
          driveSynced: false
        }

        // Extraction du contenu textuel du fichier (DOCX, XLSX, PDF, CSV, TXT)
        const extractedText = await extractTextFromFile(file)
        newFile.extractedText = extractedText

        const user = findUserByQuery(state.currentUser!.email)
        const allowed = new Set<string>([state.currentUser!.email.trim().toLowerCase()])
        if (user?.email) allowed.add(user.email.trim().toLowerCase())
        if ((user as any)?.aliases && Array.isArray((user as any).aliases)) {
          for (const a of (user as any).aliases) if (a) allowed.add(a.trim().toLowerCase())
        }

        const userSub = state.submissions.find(s => s && s.userEmail && allowed.has(s.userEmail.trim().toLowerCase()) && s.exerciseId === exerciseId)

        // Évaluation IA objective immédiate (analyse de pertinence et grille critériée à 6 critères)
        newFile.aiCorrection = generateCriteriaBasedAiCorrection(newFile, extractedText, userSub?.answer || '')

        // Remplacement ou ajout
        const idx = state.submittedFiles.findIndex(f => 
          f && f.userEmail && allowed.has(f.userEmail.trim().toLowerCase()) && f.exerciseId === exerciseId
        )
        if (idx >= 0) {
          state.submittedFiles.splice(idx, 1, newFile)
        } else {
          state.submittedFiles.push(newFile)
        }

        // Sauvegarde immédiate dans IndexedDB (binaire complet)
        try {
          await saveFileToIndexedDb(newFile)
        } catch (dbErr) {
          console.warn('Erreur sauvegarde IndexedDB:', dbErr)
        }

        // Sauvegarde allégée dans localStorage (évite le dépassement de quota 5 Mo)
        setStorage(STORAGE_KEY_FILES, state.submittedFiles)
        this.markCompleted(exerciseId)

        const fileSyncMeta = {
          id: newFile.id,
          studentName: `${state.currentUser!.firstName} ${state.currentUser!.lastName}`,
          studentEmail: state.currentUser!.email,
          exerciseTitle,
          fileName: formattedName,
          mimeType: file.type || 'application/octet-stream'
        }

        // Envoi en arrière-plan vers Google Drive via Google Apps Script
        if (cloudSync.hasConfiguredUrl()) {
          cloudSync.uploadFile({
            ...fileSyncMeta,
            base64Data: dataUrl
          }).then(driveRes => {
            if (driveRes && driveRes.success) {
              newFile.driveSynced = true
              newFile.driveUrl = driveRes.fileUrl
              setStorage(STORAGE_KEY_FILES, state.submittedFiles)
              saveFileToIndexedDb(newFile).catch(() => {})
            } else {
              enqueuePendingSync('file', fileSyncMeta)
            }
            this.syncWithCloud().catch(() => {})
          }).catch(() => {
            enqueuePendingSync('file', fileSyncMeta)
            this.syncWithCloud().catch(() => {})
          })
        } else {
          enqueuePendingSync('file', fileSyncMeta)
        }

        resolve({ success: true, file: newFile, message: `Fichier déposé : ${formattedName}` })
      }
      reader.onerror = () => resolve({ success: false, message: 'Erreur lors de la lecture du fichier.' })
      reader.readAsDataURL(file)
    })
  },

  /**
   * Détecte l'identifiant de l'exercice à partir du nom de fichier ou d'un titre
   */
  guessExerciseId(titleOrText: string, fileName: string): string {
    const combined = `${titleOrText} ${fileName}`.toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '') // sans accents

    if (combined.includes('02a') || combined.includes('2a') || combined.includes('2.a') || combined.includes('power query') || combined.includes('nutrition') || combined.includes('natation')) {
      return 'exercice-02a'
    }
    if (combined.includes('02b') || combined.includes('2b') || combined.includes('2.b') || combined.includes('logiciel') || combined.includes('outil pour quelle situation') || combined.includes('logiciels')) {
      return 'exercice-02'
    }
    if (combined.includes('01') || combined.includes('capteur') || combined.includes('ex1') || combined.includes('ex01') || combined.includes('exercice 1')) {
      return 'exercice-01'
    }
    if (combined.includes('03') || combined.includes('cyclisme') || combined.includes('poids-puissance') || combined.includes('wkg') || combined.includes('w/kg') || combined.includes('grimpeur') || combined.includes('sprinteur') || combined.includes('ex3') || combined.includes('ex03')) {
      return 'exercice-03'
    }
    if (combined.includes('04') || combined.includes('hooper') || combined.includes('rpe') || combined.includes('outils de suivi') || combined.includes('ex4') || combined.includes('ex04')) {
      return 'exercice-04'
    }
    if (combined.includes('05b') || combined.includes('5.b') || combined.includes('5b') || combined.includes('notion') || combined.includes('clara martin')) {
      return 'exercice-05b'
    }
    if (combined.includes('05') || combined.includes('decision') || combined.includes('thomas') || combined.includes('ajustement') || combined.includes('ex5') || combined.includes('ex05')) {
      return 'exercice-05'
    }
    if (combined.includes('06') || combined.includes('ia') || combined.includes('agent') || combined.includes('application ia') || combined.includes('ex6') || combined.includes('ex06')) {
      return 'exercice-06'
    }
    if (combined.includes('07') || combined.includes('football') || combined.includes('surentrainement') || combined.includes('mission finale') || combined.includes('ex7') || combined.includes('ex07')) {
      return 'exercice-07'
    }
    // Si mention de 02 sans spécification
    if (combined.includes('02') || combined.includes('ex2') || combined.includes('exercice 2')) {
      return 'exercice-02'
    }
    return 'exercice-01'
  },

  /**
   * Associe un fichier à un étudiant de la liste en analysant le nom de fichier
   */
  guessStudentFromFilename(fileName: string): User | undefined {
    const raw = fileName.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    // Recherche par nom de famille, prénom ou email
    for (const u of state.users) {
      if (!u || !u.email) continue
      const fn = (u.firstName || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      const ln = (u.lastName || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      const emailPrefix = (u.email.split('@')[0] || '').toLowerCase()

      if (ln && ln.length > 2 && raw.includes(ln)) return u
      if (fn && fn.length > 2 && raw.includes(fn)) return u
      if (emailPrefix && raw.includes(emailPrefix)) return u
      // Alias
      if ((u as any).aliases && Array.isArray((u as any).aliases)) {
        for (const al of (u as any).aliases) {
          const cleanAl = String(al).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
          if (cleanAl && cleanAl.length > 2 && raw.includes(cleanAl)) return u
        }
      }
    }
    return undefined
  },

  /**
   * Importation de devoirs d'étudiants (multi-fichiers) avec reconnaissance automatique,
   * extraction textuelle, auto-évaluation critériée et injection locale + cloud.
   */
  async importStudentFiles(files: File[], forcedStudentEmail?: string, forcedExerciseId?: string): Promise<{ success: boolean; count: number; details: string[] }> {
    let count = 0
    const details: string[] = []

    for (const file of files) {
      try {
        // Détermination de l'étudiant
        let targetUser: User | undefined
        if (forcedStudentEmail) {
          targetUser = state.users.find(u => (u?.email || '').toLowerCase().trim() === forcedStudentEmail.toLowerCase().trim())
        }
        if (!targetUser) {
          targetUser = this.guessStudentFromFilename(file.name)
        }
        // Si toujours introuvable, chercher dans le premier segment avant _ ou -
        if (!targetUser) {
          const parts = file.name.split(/[_\-\s]+/)
          for (const p of parts) {
            targetUser = this.guessStudentFromFilename(p)
            if (targetUser) break
          }
        }
        // Fallback ultime : premier étudiant de la liste ou admin courant
        if (!targetUser) {
          targetUser = state.users[0]
        }

        const studentEmail = targetUser?.email || 'etudiant@student.hech.be'
        const studentName = targetUser ? `${targetUser.firstName} ${targetUser.lastName}` : (file.name.split('.')[0] || 'Étudiant')

        // Détermination de l'exercice
        const exId = forcedExerciseId || this.guessExerciseId(file.name, file.name)
        const exItem = OFFICIAL_EVALUATION_ITEMS.find(it => it.id === exId)
        const exerciseTitle = exItem?.title || `Exercice ${exId}`

        // Lecture base64
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = (e) => resolve(e.target?.result as string || '')
          reader.onerror = reject
          reader.readAsDataURL(file)
        })

        // Extraction texte
        const extractedText = await extractTextFromFile(file)

        const formattedName = `${(targetUser?.lastName || 'Etudiant').toUpperCase()}_${targetUser?.firstName || 'Devoir'}_${exId}.${file.name.split('.').pop() || 'dat'}`

        const newFile: SubmittedFile = {
          id: 'file-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6),
          userId: targetUser?.id || '',
          userName: studentName,
          userEmail: studentEmail,
          exerciseId: exId,
          exerciseTitle: exerciseTitle,
          originalFileName: file.name,
          formattedFileName: formattedName,
          fileType: file.type || 'application/octet-stream',
          fileSize: file.size,
          dataUrl,
          extractedText,
          submittedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
          driveSynced: false
        }

        const userSub = state.submissions.find(s => (s?.userEmail || '').toLowerCase() === studentEmail.toLowerCase() && s.exerciseId === exId)
        newFile.aiCorrection = generateCriteriaBasedAiCorrection(newFile, extractedText, userSub?.answer || '')

        // Remplacement ou ajout dans state.submittedFiles
        const existingIdx = state.submittedFiles.findIndex(
          f => (f?.userEmail || '').toLowerCase().trim() === studentEmail.toLowerCase().trim() && f.exerciseId === exId
        )
        if (existingIdx >= 0) {
          state.submittedFiles[existingIdx] = newFile
        } else {
          state.submittedFiles.push(newFile)
        }

        // Marquer la progression de l'étudiant
        const curP = state.progress[studentEmail]
        if (!curP) {
          state.progress[studentEmail] = [exId]
        } else if (Array.isArray(curP)) {
          if (!curP.includes(exId)) curP.push(exId)
        } else if (typeof curP === 'object') {
          (curP as any)[exId] = true
        }

        count++
        details.push(`${file.name} -> ${studentName} (${exItem?.shortTitle || exId})`)

        // Envoi asynchrone Google Drive si connecté
        if (cloudSync.hasConfiguredUrl()) {
          cloudSync.uploadFile({
            studentName,
            studentEmail,
            exerciseTitle,
            fileName: formattedName,
            base64Data: dataUrl,
            mimeType: file.type || 'application/octet-stream'
          }).then(res => {
            if (res && res.success) {
              newFile.driveSynced = true
              newFile.driveUrl = res.fileUrl
              setStorage(STORAGE_KEY_FILES, state.submittedFiles)
            }
          }).catch(() => {})
        }
      } catch (err: any) {
        console.warn('[userStore] Erreur import fichier:', file.name, err)
      }
    }

    setStorage(STORAGE_KEY_FILES, state.submittedFiles)
    setStorage(STORAGE_KEY_PROGRESS, state.progress)
    return { success: count > 0, count, details }
  },

  /**
   * Scanne récursivement un dossier sélectionné via l'API File System Access
   * et importe automatiquement tous les fichiers de devoirs détectés (.xlsx, .docx, .pdf, .csv, .txt)
   */
  async scanDirectoryAndImportFiles(directoryHandle: any): Promise<{ success: boolean; count: number; details: string[] }> {
    const collectedFiles: File[] = []

    async function walk(dir: any) {
      for await (const entry of dir.values()) {
        if (entry.kind === 'file') {
          const ext = entry.name.split('.').pop()?.toLowerCase() || ''
          if (['xlsx', 'xls', 'docx', 'doc', 'pdf', 'csv', 'txt'].includes(ext)) {
            try {
              const file = await entry.getFile()
              collectedFiles.push(file)
            } catch (e) {}
          }
        } else if (entry.kind === 'directory') {
          await walk(entry)
        }
      }
    }

    await walk(directoryHandle)
    if (collectedFiles.length === 0) {
      return { success: false, count: 0, details: ["Aucun fichier compatible (.xlsx, .docx, .pdf) trouvé dans ce dossier."] }
    }

    return await this.importStudentFiles(collectedFiles)
  },

  /**
   * Restaure et force l'affichage de l'ensemble des travaux, fichiers déposés,
   * évaluations critériées IA et quiz certifiés des 5 préparateurs physiques.
   */
  restoreCertifiedStudentWorks(): { count: number; message: string } {
    let filesCount = 0
    INITIAL_REAL_FILES.forEach(rf => {
      if (!rf || !rf.userEmail || !rf.exerciseId) return
      const em = rf.userEmail.trim().toLowerCase()
      const existingIdx = state.submittedFiles.findIndex(f => 
        f && f.userEmail && f.userEmail.trim().toLowerCase() === em && f.exerciseId === rf.exerciseId
      )
      const clone = { ...rf }
      clone.aiCorrection = generateCriteriaBasedAiCorrection(clone, clone.extractedText || '', '')
      if (existingIdx === -1) {
        state.submittedFiles.push(clone)
      } else {
        state.submittedFiles[existingIdx] = clone
      }
      filesCount++
    })
    setStorage(STORAGE_KEY_FILES, state.submittedFiles)

    INITIAL_REAL_SUBMISSIONS.forEach(rs => {
      if (!rs || !rs.userEmail || !rs.exerciseId) return
      const em = rs.userEmail.trim().toLowerCase()
      const existing = state.submissions.find(s => 
        s && s.userEmail && s.userEmail.trim().toLowerCase() === em && s.exerciseId === rs.exerciseId
      )
      if (!existing) state.submissions.push({ ...rs })
    })
    setStorage(STORAGE_KEY_SUBMISSIONS, state.submissions)

    INITIAL_REAL_QUIZZES.forEach(rq => {
      if (!rq || !rq.userEmail || !rq.moduleId) return
      const em = rq.userEmail.trim().toLowerCase()
      const existing = state.quizAttempts.find(q => 
        q && q.userEmail && q.userEmail.trim().toLowerCase() === em && q.moduleId === rq.moduleId && q.id === rq.id
      )
      if (!existing) state.quizAttempts.push({ ...rq })
    })
    setStorage(STORAGE_KEY_QUIZZES, state.quizAttempts)

    state.submittedFiles.forEach(f => {
      if (f && f.userEmail && f.exerciseId) {
        const em = f.userEmail.trim().toLowerCase()
        const p = state.progress[em]
        if (!p) {
          state.progress[em] = [f.exerciseId]
        } else if (Array.isArray(p)) {
          if (!p.includes(f.exerciseId)) p.push(f.exerciseId)
        } else if (typeof p === 'object') {
          (p as any)[f.exerciseId] = true
        }
      }
    })
    setStorage(STORAGE_KEY_PROGRESS, state.progress)

    return {
      count: filesCount,
      message: `✓ ${filesCount} travaux et l'ensemble des tentatives de quiz ont été restaurés et évalués par l'IA !`
    }
  },

  deleteStudentFile(fileId: string) {
    const idx = state.submittedFiles.findIndex(f => f.id === fileId)
    if (idx >= 0) {
      state.submittedFiles.splice(idx, 1)
      setStorage(STORAGE_KEY_FILES, state.submittedFiles)
      return { success: true }
    }
    return { success: false }
  },

  purgePlaceholderTextFiles() {
    const before = state.submittedFiles.length
    state.submittedFiles = state.submittedFiles.filter(f =>
      !!(f && (f.dataUrl || f.driveUrl || (f as any).fileUrl))
    )
    const removed = before - state.submittedFiles.length
    setStorage(STORAGE_KEY_FILES, state.submittedFiles)
    if (typeof window !== 'undefined') {
      localStorage.setItem('hech_prepa_purged_placeholders_v1', 'true')
    }
    // Recalculer progress pour ne garder que les exercices réellement remis (fichier réel, soumission texte ou quiz)
    const nextProgress: Record<string, string[]> = {}
    state.submittedFiles.forEach(f => {
      if (f && f.userEmail && f.exerciseId) {
        const em = f.userEmail.trim().toLowerCase()
        if (!nextProgress[em]) nextProgress[em] = []
        if (!nextProgress[em].includes(f.exerciseId)) nextProgress[em].push(f.exerciseId)
      }
    })
    state.submissions.forEach(s => {
      if (s && s.userEmail && s.exerciseId && (s.answer || '').trim().length > 10) {
        const em = s.userEmail.trim().toLowerCase()
        if (!nextProgress[em]) nextProgress[em] = []
        if (!nextProgress[em].includes(s.exerciseId)) nextProgress[em].push(s.exerciseId)
      }
    })
    state.progress = nextProgress
    setStorage(STORAGE_KEY_PROGRESS, state.progress)
    return { success: true, removed }
  },

  async downloadSubmittedFile(file: SubmittedFile) {
    if (!file) return
    const fileName = file.formattedFileName || file.originalFileName || 'document'
    const targetFileUrl = (file as any).fileUrl || ''

    if (typeof window !== 'undefined' && targetFileUrl) {
      const link = document.createElement('a')
      link.href = targetFileUrl
      link.download = fileName
      link.target = '_blank'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      return
    }

    let dataUrl = file.dataUrl || ''
    if (!dataUrl) {
      const realMatch = INITIAL_REAL_FILES.find((rf: any) =>
        rf.id === file.id ||
        ((rf.userEmail || '').toLowerCase() === (file.userEmail || '').toLowerCase() && rf.exerciseId === file.exerciseId)
      )
      if (realMatch) {
        if (realMatch.dataUrl) {
          dataUrl = realMatch.dataUrl
          file.dataUrl = dataUrl
        }
        if (!file.fileSize && realMatch.fileSize) file.fileSize = realMatch.fileSize
      }
    }

    if (!dataUrl && typeof window !== 'undefined') {
      try {
        const idbRecord = await getFileFromIndexedDb(file.id)
        if (idbRecord && idbRecord.dataUrl) {
          dataUrl = idbRecord.dataUrl
          file.dataUrl = dataUrl
        }
      } catch {}
    }

    if (dataUrl) {
      try {
        const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
        const binaryStr = atob(base64Data)
        const len = binaryStr.length
        const bytes = new Uint8Array(len)
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryStr.charCodeAt(i)
        }
        const mime = file.fileType || (fileName.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream')
        const blob = new Blob([bytes], { type: mime })
        const blobUrl = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = blobUrl
        link.setAttribute('download', fileName)
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        setTimeout(() => URL.revokeObjectURL(blobUrl), 10000)
        return
      } catch (e) {
        const link = document.createElement('a')
        link.href = dataUrl
        link.setAttribute('download', fileName)
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        return
      }
    }

    const driveId = (file as any).driveId || (file.driveUrl ? (file.driveUrl.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] || '') : '')
    if (driveId && typeof window !== 'undefined') {
      window.open(`https://drive.google.com/uc?export=download&id=${driveId}`, '_blank')
      return
    }

    if (file.driveUrl && typeof window !== 'undefined') {
      window.open(file.driveUrl, '_blank')
      return
    }

    if (file.extractedText && typeof window !== 'undefined') {
      const blob = new Blob([file.extractedText], { type: 'text/plain;charset=utf-8' })
      const blobUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = blobUrl
      link.setAttribute('download', fileName.replace(/\.[^/.]+$/, "") + ".txt")
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000)
      return
    }

    if (typeof window !== 'undefined') {
      alert("Le document n'a pas de fichier binaire disponible au téléchargement direct.")
    }
  },

  getUserFiles(email?: string): SubmittedFile[] {
    const rawEmail = (email || state.currentUser?.email || '').trim().toLowerCase()
    if (!rawEmail) return []
    const user = findUserByQuery(rawEmail)
    const allowed = new Set<string>([rawEmail])
    if (user?.email) allowed.add(user.email.trim().toLowerCase())
    if ((user as any)?.aliases && Array.isArray((user as any).aliases)) {
      for (const a of (user as any).aliases) if (a) allowed.add(a.trim().toLowerCase())
    }
    return state.submittedFiles.filter(f => f && f.userEmail && allowed.has(f.userEmail.trim().toLowerCase()))
  },

  // Synchronisation directe vers le dossier Google Drive local via l'API File System Access
  async syncFilesToDirectory(directoryHandle: any): Promise<{ count: number; errorCount: number }> {
    let count = 0
    let errorCount = 0

    for (const f of state.submittedFiles) {
      if (!f.dataUrl) continue
      try {
        const rawName = f.userName || (f.userEmail ? f.userEmail.split('@')[0] : 'Etudiant_Inconnu')
        const safeStudentFolder = rawName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'Etudiant'
        const studentDirHandle = await directoryHandle.getDirectoryHandle(safeStudentFolder, { create: true })

        const targetFileName = f.formattedFileName || f.originalFileName || 'devoir.xlsx'
        const fileHandle = await studentDirHandle.getFileHandle(targetFileName, { create: true })
        const writable = await fileHandle.createWritable()
        
        const base64Content = f.dataUrl.split(',')[1] || f.dataUrl
        const byteCharacters = atob(base64Content)
        const byteNumbers = new Array(byteCharacters.length)
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i)
        }
        const byteArray = new Uint8Array(byteNumbers)
        const blob = new Blob([byteArray], { type: f.fileType || 'application/octet-stream' })

        await writable.write(blob)
        await writable.close()
        f.driveSynced = true
        count++
      } catch (err) {
        console.error(`Erreur d'écriture pour ${f.formattedFileName}:`, err)
        errorCount++
      }
    }

    setStorage(STORAGE_KEY_FILES, state.submittedFiles)
    return { count, errorCount }
  },

  findUserByQuery(query: string): User | undefined {
    return findUserByQuery(query)
  },

  regradeAllSubmittedWorks(): { count: number } {
    let count = 0
    state.submittedFiles.forEach(f => {
      if (!f) return
      const sub = state.submissions.find(
        s => s && (s.userEmail || '').toLowerCase().trim() === (f.userEmail || '').toLowerCase().trim() && s.exerciseId === f.exerciseId
      )
      f.aiCorrection = generateCriteriaBasedAiCorrection(f, f.extractedText || '', sub?.answer || '')
      count++
    })
    setStorage(STORAGE_KEY_FILES, state.submittedFiles)
    return { count }
  },

  saveQuizAttempt(attempt: Omit<QuizAttempt, 'id' | 'submittedAt'>) {
    const newAttempt: QuizAttempt = {
      ...attempt,
      id: 'quiz-' + Date.now(),
      submittedAt: new Date().toISOString().replace('T', ' ').substring(0, 16)
    }
    state.quizAttempts.push(newAttempt)
    setStorage(STORAGE_KEY_QUIZZES, state.quizAttempts)

    if (!state.currentUser || newAttempt.userEmail === 'invite@hech.be') {
      // Sauvegarde en attente pour rattachement automatique dès la connexion de l'étudiant
      const pending = getStorage<QuizAttempt[]>(STORAGE_KEY_PENDING_QUIZZES, [])
      pending.push(newAttempt)
      setStorage(STORAGE_KEY_PENDING_QUIZZES, pending)
    } else {
      this.markCompleted(attempt.moduleId)
      cloudSync.pushQuizAttempt(newAttempt).then(ok => {
        if (!ok) enqueuePendingSync('quiz', newAttempt)
      }).catch(() => {
        enqueuePendingSync('quiz', newAttempt)
      })
    }
  },

  markCompleted(itemId: string, email?: string) {
    const userEmail = (email || state.currentUser?.email || '').trim().toLowerCase()
    if (!userEmail) return
    const p = state.progress[userEmail]
    if (!p) {
      state.progress[userEmail] = [itemId]
      setStorage(STORAGE_KEY_PROGRESS, state.progress)
    } else if (Array.isArray(p)) {
      if (!p.includes(itemId)) {
        p.push(itemId)
        setStorage(STORAGE_KEY_PROGRESS, state.progress)
      }
    } else if (typeof p === 'object') {
      (p as any)[itemId] = true
      setStorage(STORAGE_KEY_PROGRESS, state.progress)
    }
  },

  isCompleted(itemId: string, email?: string): boolean {
    const rawEmail = (email || state.currentUser?.email || '').trim().toLowerCase()
    if (!rawEmail) return false
    const user = findUserByQuery(rawEmail)
    const allowed = new Set<string>([rawEmail])
    if (user?.email) allowed.add(user.email.toLowerCase())
    if ((user as any)?.aliases && Array.isArray((user as any).aliases)) {
      for (const a of (user as any).aliases) if (a) allowed.add(a.toLowerCase())
    }

    if (itemId === 'quiz') {
      return state.quizAttempts.some(q => q && q.userEmail && allowed.has(q.userEmail.toLowerCase().trim()))
    }
    const hasFile = state.submittedFiles.some(f => f && f.userEmail && allowed.has(f.userEmail.toLowerCase().trim()) && f.exerciseId === itemId)
    const hasSub = state.submissions.some(s => s && s.userEmail && allowed.has(s.userEmail.toLowerCase().trim()) && s.exerciseId === itemId && (s.answer || '').trim().length > 10)
    const inProg = Array.from(allowed).some(em => {
      const p = state.progress[em]
      if (!p) return false
      if (Array.isArray(p)) return p.includes(itemId)
      if (typeof p === 'object') return !!(p as any)[itemId]
      return false
    })
    return hasFile || hasSub || inProg
  },

  getExerciseFeedback(exerciseId: string, email?: string): ExerciseTeacherFeedback | undefined {
    const rawEmail = (email || state.currentUser?.email || '').trim().toLowerCase()
    if (!rawEmail) return undefined
    const user = findUserByQuery(rawEmail)
    const allowed = [rawEmail]
    if (user?.email && !allowed.includes(user.email.toLowerCase())) allowed.push(user.email.toLowerCase())
    if ((user as any)?.aliases && Array.isArray((user as any).aliases)) {
      for (const a of (user as any).aliases) if (a && !allowed.includes(a.toLowerCase())) allowed.push(a.toLowerCase())
    }

    // Recherche dans exerciseFeedbacks
    const foundFb = state.exerciseFeedbacks.find(f => f && f.userEmail && allowed.includes(f.userEmail.toLowerCase()) && f.exerciseId === exerciseId)
    if (foundFb) return foundFb

    // Repli vers teacherGrade du fichier déposé si existant
    const file = state.submittedFiles.find(
      f => f && f.exerciseId === exerciseId && allowed.includes((f.userEmail || '').toLowerCase())
    )
    if (file?.teacherGrade && (file.teacherGrade.feedback || file.teacherGrade.status === 'graded')) {
      return {
        userEmail: file.userEmail,
        userName: file.userName,
        exerciseId,
        exerciseTitle: file.exerciseTitle,
        score: file.teacherGrade.score,
        maxScore: file.teacherGrade.maxScore || 20,
        feedback: file.teacherGrade.feedback,
        gradedAt: file.teacherGrade.gradedAt,
        status: file.teacherGrade.status
      }
    }

    return undefined
  },

  saveTeacherGrade(fileId: string, score: number, feedback: string = '') {
    const file = state.submittedFiles.find(f => f.id === fileId)
    if (!file) return { success: false }
    file.teacherGrade = {
      score,
      maxScore: 20,
      feedback,
      gradedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
      status: 'graded'
    }
    setStorage(STORAGE_KEY_FILES, state.submittedFiles)

    // Synchronisation avec exerciseFeedbacks
    const existingFb = state.exerciseFeedbacks.find(f => (f?.userEmail || '').toLowerCase() === file.userEmail.toLowerCase() && f.exerciseId === file.exerciseId)
    if (existingFb) {
      existingFb.score = score
      existingFb.feedback = feedback
      existingFb.gradedAt = file.teacherGrade.gradedAt
      existingFb.status = 'graded'
    } else {
      state.exerciseFeedbacks.push({
        userEmail: file.userEmail,
        userName: file.userName,
        exerciseId: file.exerciseId,
        exerciseTitle: file.exerciseTitle,
        score,
        maxScore: 20,
        feedback,
        gradedAt: file.teacherGrade.gradedAt,
        status: 'graded'
      })
    }
    setStorage(STORAGE_KEY_EXERCISE_FEEDBACKS, state.exerciseFeedbacks)
    return { success: true }
  },

  saveExerciseFeedback(email: string, exerciseId: string, feedback: string, score: number, title?: string) {
    const cleanEmail = (email || '').toLowerCase().trim()
    const existingFb = state.exerciseFeedbacks.find(f => (f?.userEmail || '').toLowerCase() === cleanEmail && f.exerciseId === exerciseId)
    const now = new Date().toISOString().replace('T', ' ').substring(0, 16)
    if (existingFb) {
      existingFb.feedback = feedback
      existingFb.score = score
      existingFb.gradedAt = now
      existingFb.status = 'graded'
    } else {
      const user = state.users.find(u => (u?.email || '').toLowerCase().trim() === cleanEmail)
      state.exerciseFeedbacks.push({
        userEmail: cleanEmail,
        userName: user ? `${user.firstName} ${user.lastName}` : cleanEmail,
        exerciseId,
        exerciseTitle: title || exerciseId,
        score,
        maxScore: 20,
        feedback,
        gradedAt: now,
        status: 'graded'
      })
    }
    setStorage(STORAGE_KEY_EXERCISE_FEEDBACKS, state.exerciseFeedbacks)
  },

  async analyzeFileWithAi(fileId: string): Promise<{ success: boolean; file?: SubmittedFile; message: string }> {
    const file = state.submittedFiles.find(f => f.id === fileId)
    if (!file) return { success: false, message: "Fichier introuvable." }

    const userSub = state.submissions.find(s => (s?.userEmail || '').toLowerCase() === file.userEmail.toLowerCase() && s.exerciseId === file.exerciseId)
    const textContent = userSub?.answer || ''

    let extracted = file.extractedText || ''
    if (!extracted && file.dataUrl) {
      extracted = await extractTextFromDataUrl(file.dataUrl, file.originalFileName || file.formattedFileName)
      if (extracted) file.extractedText = extracted
    }

    let aiResult: AiCorrection | null = null

    // Tentative Local First Ollama avec le contenu réel du fichier
    try {
      const prompt = `Tu es un évaluateur pédagogique spécialisé dans l'évaluation de productions d'étudiants de l'enseignement supérieur en préparation physique et sciences du sport.
Mission : Corriger le devoir remis par l'étudiant ${file.userName} (${file.userEmail}) pour l'exercice suivant :
Titre de l'exercice : "${file.exerciseTitle}" (ID: ${file.exerciseId})
Nom du fichier : "${file.originalFileName}"
Notes textuelles de l'étudiant : "${textContent}".
Contenu extrait du document de l'étudiant :
"""
${extracted ? extracted.substring(0, 3500) : '(Fichier binaire sans texte extrait direct)'}
"""

RÈGLES D'OBJECTIVITÉ ABSOLUE :
- Vérifie d'abord la PERTINENCE du document. Si le document déposé est hors-sujet (aucun rapport avec la préparation physique ou l'exercice demandé), attribue Niveau 0 ou 1 et une note entre 0 et 3/20.
- Applique strictement la grille à 6 critères pondérés :
  - Critère 1 – Compréhension et respect de la consigne (15 %) [Niveau /4, Points /15]
  - Critère 2 – Exactitude des contenus (25 %) [Niveau /4, Points /25]
  - Critère 3 – Maîtrise de la méthode (20 %) [Niveau /4, Points /20]
  - Critère 4 – Maîtrise technique et numérique (20 %) [Niveau /4, Points /20]
  - Critère 5 – Analyse, interprétation et justification (15 %) [Niveau /4, Points /15]
  - Critère 6 – Qualité et clarté de la production (5 %) [Niveau /4, Points /5]

Réponds UNIQUEMENT avec un JSON strict contenant la structure suivante :
{
  "suggestedScore": 14.5,
  "totalPoints100": 72.5,
  "summary": "Synthèse globale de 3 à 5 phrases.",
  "strengths": ["Point fort 1", "Point fort 2"],
  "improvements": ["Point à améliorer 1"],
  "nextSteps": ["Priorité 1", "Priorité 2"],
  "criteriaTable": [
    { "name": "Critère 1 – Compréhension et respect de la consigne", "weightPct": 15, "level": 3, "levelLabel": "Niveau 3", "score": 11, "maxScore": 15, "comment": "..." },
    { "name": "Critère 2 – Exactitude des contenus", "weightPct": 25, "level": 3, "levelLabel": "Niveau 3", "score": 18, "maxScore": 25, "comment": "..." },
    { "name": "Critère 3 – Maîtrise de la méthode", "weightPct": 20, "level": 3, "levelLabel": "Niveau 3", "score": 15, "maxScore": 20, "comment": "..." },
    { "name": "Critère 4 – Maîtrise technique et numérique", "weightPct": 20, "level": 3, "levelLabel": "Niveau 3", "score": 14, "maxScore": 20, "comment": "..." },
    { "name": "Critère 5 – Analyse, interprétation et justification", "weightPct": 15, "level": 3, "levelLabel": "Niveau 3", "score": 10.5, "maxScore": 15, "comment": "..." },
    { "name": "Critère 6 – Qualité et clarté de la production", "weightPct": 5, "level": 4, "levelLabel": "Niveau 4", "score": 4, "maxScore": 5, "comment": "..." }
  ]
}`

      const ctrl = new AbortController()
      const tId = setTimeout(() => ctrl.abort(), 3500)
      const resp = await fetch('http://localhost:11434/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'qwen2.5-coder', prompt, stream: false, format: 'json' }),
        signal: ctrl.signal
      })
      clearTimeout(tId)

      if (resp.ok) {
        const d = await resp.json()
        const parsed = JSON.parse(d.response)
        aiResult = {
          status: 'analyzed',
          suggestedScore: Number(parsed.suggestedScore) || 12,
          maxScore: 20,
          totalPoints100: Number(parsed.totalPoints100) || 60,
          criteriaTable: parsed.criteriaTable || [],
          summary: parsed.summary || "Devoir analysé selon la grille critériée.",
          strengths: parsed.strengths || [],
          improvements: parsed.improvements || [],
          nextSteps: parsed.nextSteps || [],
          correctedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
          modelUsed: 'Qwen Coder 2.5 (Local Ollama)'
        }
      }
    } catch (e) {}

    if (!aiResult) {
      aiResult = generateCriteriaBasedAiCorrection(file, extracted || textContent, textContent)
    }

    file.aiCorrection = aiResult
    setStorage(STORAGE_KEY_FILES, state.submittedFiles)
    return { success: true, file, message: `Correction effectuée avec succès : ${aiResult.suggestedScore}/20` }
  },

  // ==========================================
  // ÉVALUATION OFFICIELLE & DOSSIER ÉTUDIANT
  // ==========================================

  getStudentEvaluation(email?: string) {
    const targetEmail = (email || state.currentUser?.email || '').trim().toLowerCase()
    const user = findUserByQuery(targetEmail)
    const allowed = [targetEmail]
    if (user?.email && !allowed.includes(user.email.toLowerCase())) allowed.push(user.email.toLowerCase())
    if ((user as any)?.aliases && Array.isArray((user as any).aliases)) {
      for (const a of (user as any).aliases) if (a && !allowed.includes(a.toLowerCase())) allowed.push(a.toLowerCase())
    }

    let evalRec: EvaluationRecord = {
      userEmail: targetEmail,
      itemsScores: {},
      itemsFeedbacks: {},
      teacherFeedback: ''
    }
    for (const em of allowed) {
      if (state.evaluations && state.evaluations[em]) {
        evalRec = state.evaluations[em]
        break
      }
    }

    // 1. Quizzes (Moyenne des quiz du cours, convertie sur 10 points)
    const userQuizzes = state.quizAttempts.filter(q => q && q.userEmail && allowed.includes(q.userEmail.toLowerCase().trim()))
    const bestQuizzes: Record<string, number> = {}
    userQuizzes.forEach(q => {
      const normMod = normalizeQuizId(q.moduleId)
      const current = bestQuizzes[normMod] || 0
      if ((q.score || 0) > current) {
        bestQuizzes[normMod] = q.score || 0
      }
    })
    const totalPointsAcquired = Object.values(bestQuizzes).reduce((acc, pts) => acc + pts, 0)
    const quizCount = Object.keys(bestQuizzes).length
    let quizAiScore = 0
    if (quizCount > 0) {
      // 6 quiz de 10 points = 60 points max au total (plafonné à 10)
      quizAiScore = Math.min(10, Math.round(((totalPointsAcquired / 60) * 10) * 10) / 10)
    }
    const isQuizDone = quizCount > 0

    // Construction des 8 composantes de la pondération officielle
    const evaluationItems = OFFICIAL_EVALUATION_ITEMS.map(def => {
      if (def.id === 'quiz') {
        const effDeadlineQuiz = this.getExerciseDeadline('quiz')
        const quizDeadlineDate = parseDeadline(effDeadlineQuiz.deadline)
        const isQuizOverdue = !isQuizDone && !!quizDeadlineDate && (new Date() > quizDeadlineDate)
        const quizDaysOverdue = isQuizOverdue && quizDeadlineDate ? Math.max(1, Math.floor((new Date().getTime() - quizDeadlineDate.getTime()) / (1000 * 60 * 60 * 24))) : 0
        const quizAlarmInfo = isQuizOverdue ? getAlarmLevelInfo(quizDaysOverdue) : getAlarmLevelInfo(-1)

        let teacherScore = evalRec.quizScore !== undefined ? evalRec.quizScore : (evalRec.itemsScores?.['quiz'] !== undefined ? evalRec.itemsScores['quiz'] : (isQuizDone ? quizAiScore : 0))
        teacherScore = Math.min(def.maxPoints, Math.max(0, Number(teacherScore || 0)))

        return {
          id: 'quiz',
          title: def.title,
          shortTitle: def.shortTitle,
          maxPoints: def.maxPoints,
          weightPct: def.weightPct,
          category: 'quiz' as const,
          semester: def.semester,
          score: teacherScore,
          aiScore: isQuizDone ? quizAiScore : 0,
          aiSummary: isQuizDone ? `${quizCount}/6 quiz complété(s) • Total brut : ${totalPointsAcquired}/60 pts` : 'Aucun quiz passé sur la plateforme (0 pt)',
          teacherScore,
          feedback: evalRec.itemsFeedbacks?.['quiz'] || (!isQuizDone ? 'Quiz non passés (0 pt)' : ''),
          completed: isQuizDone,
          file: null,
          quizAttempts: userQuizzes,
          submission: null,
          deadline: effDeadlineQuiz.deadline,
          deadlineLabel: effDeadlineQuiz.deadlineLabel,
          isOverdue: isQuizOverdue,
          daysOverdue: quizDaysOverdue,
          alarmLevel: quizAlarmInfo.level,
          alarmColor: quizAlarmInfo.color,
          alarmBgColor: quizAlarmInfo.bgColor,
          alarmBorderColor: quizAlarmInfo.borderColor,
          alarmLabel: quizAlarmInfo.label,
          alarmIcon: quizAlarmInfo.icon
        }
      }

      // Exercices 01 à 07
      const file = state.submittedFiles.find(f => f && f.userEmail && allowed.includes(f.userEmail.toLowerCase().trim()) && f?.exerciseId === def.id)
      const submission = state.submissions.find(s => s && s.userEmail && allowed.includes(s.userEmail.toLowerCase().trim()) && s?.exerciseId === def.id)
      const feedback = state.exerciseFeedbacks.find(fb => fb && fb.userEmail && allowed.includes(fb.userEmail.toLowerCase().trim()) && fb?.exerciseId === def.id)
      
      const fileText = `${file?.extractedText || ''} ${submission?.answer || ''}`.trim()
      const fileWords = fileText.toLowerCase().match(/[a-zà-ÿ0-9_-]+/g) || []
      const hasRealFile = !!file && ((file.fileSize || 0) >= 500 || fileWords.length >= 15 || (file.aiCorrection && file.aiCorrection.suggestedScore > 0))
      const hasRealSubmission = !!submission && !!submission.answer && submission.answer.trim().length > 15
      const isDone = hasRealFile || hasRealSubmission

      const effDeadline = this.getExerciseDeadline(def.id)
      const deadlineDate = parseDeadline(effDeadline.deadline)
      const isOverdue = !isDone && !!deadlineDate && (new Date() > deadlineDate)
      const daysOverdue = isOverdue && deadlineDate ? Math.max(1, Math.floor((new Date().getTime() - deadlineDate.getTime()) / (1000 * 60 * 60 * 24))) : 0
      const alarmInfo = isOverdue ? getAlarmLevelInfo(daysOverdue) : getAlarmLevelInfo(-1)

      // Calcul de la cote IA suggérée : Barème strict 0 pt si non rendu ou document vide
      let aiScore = 0
      let aiSummary = ''
      if (!isDone) {
        aiScore = 0
        aiSummary = (!file && !submission) ? `Exercice non rendu (0 / ${def.maxPoints} pts)` : `Document déposé vide ou inexploitable (0 / ${def.maxPoints} pts)`
      } else if (file?.aiCorrection?.suggestedScore !== undefined) {
        const rawOutOf20 = Number(file.aiCorrection.suggestedScore) || 0
        aiScore = Math.round(((rawOutOf20 / 20) * def.maxPoints) * 10) / 10
        aiSummary = file.aiCorrection.summary || 'Devoir analysé par l\'IA'
      } else if (file) {
        const directCorrection = generateCriteriaBasedAiCorrection(file, file.extractedText || '', '')
        file.aiCorrection = directCorrection
        const rawOutOf20 = Number(directCorrection.suggestedScore) || 0
        aiScore = Math.round(((rawOutOf20 / 20) * def.maxPoints) * 10) / 10
        aiSummary = directCorrection.summary || 'Devoir analysé par l\'IA'
      } else if (submission) {
        const directCorrection = generateCriteriaBasedAiCorrection({ exerciseId: def.id, userEmail: targetEmail, originalFileName: 'submission' } as any, submission.answer || '', '')
        const rawOutOf20 = Number(directCorrection.suggestedScore) || 0
        aiScore = Math.round(((rawOutOf20 / 20) * def.maxPoints) * 10) / 10
        aiSummary = directCorrection.summary || 'Réponse analysée par l\'IA'
      } else {
        aiScore = 0
        aiSummary = `Exercice non rendu (0 / ${def.maxPoints} pts)`
      }

      // Cote enseignant enregistrée (0 si non rendu ou vide sauf saisie manuelle)
      let teacherScore: number
      if (evalRec.itemsScores && evalRec.itemsScores[def.id] !== undefined) {
        teacherScore = evalRec.itemsScores[def.id]
      } else if (!isDone) {
        teacherScore = 0
      } else if (feedback && typeof feedback.score === 'number') {
        // Si feedback ancien était sur 20, convertir vers le barème max de l'item
        teacherScore = Math.round(((feedback.score / 20) * def.maxPoints) * 10) / 10
      } else if (file?.teacherGrade && typeof file.teacherGrade.score === 'number') {
        teacherScore = Math.round(((file.teacherGrade.score / 20) * def.maxPoints) * 10) / 10
      } else if (aiScore === 0) {
        teacherScore = 0
      } else {
        teacherScore = aiScore
      }
      teacherScore = Math.min(def.maxPoints, Math.max(0, Number(teacherScore || 0)))

      const teacherComment = evalRec.itemsFeedbacks?.[def.id] || feedback?.feedback || file?.teacherGrade?.feedback || (!isDone ? aiSummary : '')

      return {
        id: def.id,
        title: def.title,
        shortTitle: def.shortTitle,
        maxPoints: def.maxPoints,
        weightPct: def.weightPct,
        category: def.category,
        semester: def.semester,
        score: teacherScore,
        aiScore,
        aiSummary,
        teacherScore,
        feedback: teacherComment,
        completed: isDone,
        file,
        submission,
        deadline: effDeadline.deadline,
        deadlineLabel: effDeadline.deadlineLabel,
        isOverdue,
        daysOverdue,
        alarmLevel: alarmInfo.level,
        alarmColor: alarmInfo.color,
        alarmBgColor: alarmInfo.bgColor,
        alarmBorderColor: alarmInfo.borderColor,
        alarmLabel: alarmInfo.label,
        alarmIcon: alarmInfo.icon
      }
    })

    const q1Items = evaluationItems.filter(it => it.semester === 'Q1')
    const q2Items = evaluationItems.filter(it => it.semester === 'Q2')
    const q1 = { items: q1Items, ...computeCourseTotals(q1Items) }
    const q2 = { items: q2Items, ...computeCourseTotals(q2Items) }

    const overall = computeCourseTotals(evaluationItems)
    const lateInfo = this.getStudentLateStatus(targetEmail)

    return {
      user,
      email: targetEmail,
      items: evaluationItems,
      q1,
      q2,
      quizzesAverageOutOf10: quizAiScore,
      totalScore: overall.totalScore,
      totalMax: overall.totalMax,
      totalOutOf20: overall.totalOutOf20,
      percentage: overall.percentage,
      isPassing: overall.isPassing,
      mention: overall.mention,
      lateInfo,
      feedback: evalRec.teacherFeedback || ''
    }
  },

  saveFullStudentEvaluation(email: string, itemsGrades: { id: string; teacherScore: number; feedback?: string }[], generalFeedback: string = '') {
    const targetEmail = email.trim().toLowerCase()
    if (!state.evaluations[targetEmail]) {
      state.evaluations[targetEmail] = {
        userEmail: targetEmail,
        itemsScores: {},
        itemsFeedbacks: {},
        teacherFeedback: ''
      }
    }
    const rec = state.evaluations[targetEmail]
    if (!rec.itemsScores) rec.itemsScores = {}
    if (!rec.itemsFeedbacks) rec.itemsFeedbacks = {}

    for (const item of itemsGrades) {
      rec.itemsScores[item.id] = Number(item.teacherScore) || 0
      if (item.feedback !== undefined) {
        rec.itemsFeedbacks[item.id] = item.feedback
      }
      if (item.id === 'quiz') {
        rec.quizScore = Number(item.teacherScore) || 0
      }
    }
    rec.teacherFeedback = generalFeedback
    rec.lastGradedAt = new Date().toISOString()
    setStorage(STORAGE_KEY_EVALUATIONS, state.evaluations)
    return { success: true, message: "La grille d'évaluation a été enregistrée avec succès !" }
  },

  getClassEvaluationStats() {
    const activeUsers = state.users.filter(u => u && u.email && u.status !== 'archived')
    if (activeUsers.length === 0) {
      return {
        totalStudents: 0,
        averageScore100: 0,
        averageOutOf20: 0,
        q1AverageScore100: 0,
        q1AverageOutOf20: 0,
        q2AverageScore100: 0,
        q2AverageOutOf20: 0,
        passingCount: 0,
        passingRate: 0,
        highestNote: 0,
        lowestNote: 0,
        lateStudentsCount: 0
      }
    }

    const evals = activeUsers.map(u => this.getStudentEvaluation(u.email))
    const total100Sum = evals.reduce((acc, ev) => acc + ev.q1.totalScore, 0)
    const outOf20Sum = evals.reduce((acc, ev) => acc + ev.totalOutOf20, 0)
    const q1Sum100 = evals.reduce((acc, ev) => acc + ev.q1.totalScore, 0)
    const q1Sum20 = evals.reduce((acc, ev) => acc + ev.q1.totalOutOf20, 0)
    const q2Sum100 = evals.reduce((acc, ev) => acc + ev.q2.totalScore, 0)
    const q2Sum20 = evals.reduce((acc, ev) => acc + ev.q2.totalOutOf20, 0)
    const passingCount = evals.filter(ev => ev.isPassing).length
    const lateStudentsCount = evals.filter(ev => ev.lateInfo && ev.lateInfo.isLate).length

    const notes20 = evals.map(ev => ev.totalOutOf20)
    const highestNote = notes20.length > 0 ? Math.max(...notes20) : 0
    const lowestNote = notes20.length > 0 ? Math.min(...notes20) : 0

    return {
      totalStudents: activeUsers.length,
      averageScore100: Math.round((total100Sum / activeUsers.length) * 10) / 10,
      averageOutOf20: Math.round((outOf20Sum / activeUsers.length) * 10) / 10,
      q1AverageScore100: Math.round((q1Sum100 / activeUsers.length) * 10) / 10,
      q1AverageOutOf20: Math.round((q1Sum20 / activeUsers.length) * 10) / 10,
      q2AverageScore100: Math.round((q2Sum100 / activeUsers.length) * 10) / 10,
      q2AverageOutOf20: Math.round((q2Sum20 / activeUsers.length) * 10) / 10,
      passingCount,
      passingRate: Math.round((passingCount / activeUsers.length) * 100),
      highestNote,
      lowestNote,
      lateStudentsCount
    }
  },

  getStudentFullDossier(email?: string) {
    const targetEmail = (email || state.currentUser?.email || '').trim().toLowerCase()
    const user = findUserByQuery(targetEmail)
    const allowed = [targetEmail]
    if (user?.email && !allowed.includes(user.email.toLowerCase())) allowed.push(user.email.toLowerCase())
    if ((user as any)?.aliases && Array.isArray((user as any).aliases)) {
      for (const a of (user as any).aliases) if (a && !allowed.includes(a.toLowerCase())) allowed.push(a.toLowerCase())
    }

    const evaluation = this.getStudentEvaluation(targetEmail)
    const userFiles = state.submittedFiles.filter(f => f && f.userEmail && allowed.includes(f.userEmail.toLowerCase().trim()))
    const userSubs = state.submissions.filter(s => s && s.userEmail && allowed.includes(s.userEmail.toLowerCase().trim()))
    const userQuizzes = state.quizAttempts.filter(q => q && q.userEmail && allowed.includes(q.userEmail.toLowerCase().trim()))

    return {
      user,
      email: targetEmail,
      evaluation,
      files: userFiles,
      submissions: userSubs,
      quizzes: userQuizzes,
      items: evaluation.items || []
    }
  },

  // ==========================================
  // GESTION DES ÉCHÉANCES & ALARMES
  // ==========================================

  getExerciseDeadline(exerciseId: string) {
    const _ = deadlinesTrigger.value
    const rawObj = state.deadlines[exerciseId]
    const raw = typeof rawObj === 'object' && rawObj !== null ? (rawObj.deadline || '') : (rawObj || '')
    if (!raw || typeof raw !== 'string' || !raw.trim()) {
      return {
        isDefined: false,
        deadline: '',
        display: 'Non fixée',
        label: 'Non fixée',
        deadlineLabel: 'Non fixée',
        isPast: false,
        daysDiff: 0
      }
    }
    const d = parseDeadline(raw)
    const label = typeof rawObj === 'object' && rawObj?.deadlineLabel ? rawObj.deadlineLabel : formatDeadlineDisplay(raw)
    if (!d) {
      return {
        isDefined: false,
        deadline: raw,
        display: raw,
        label,
        deadlineLabel: label,
        isPast: false,
        daysDiff: 0
      }
    }
    const now = new Date()
    const isPast = now.getTime() > d.getTime()
    const daysDiff = Math.abs(Math.floor((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
    return {
      isDefined: true,
      deadline: raw,
      display: label,
      label,
      deadlineLabel: label,
      isPast,
      daysDiff
    }
  },

  setExerciseDeadline(exerciseId: string, deadline: string, label?: string) {
    if (!deadline || !deadline.trim()) {
      delete state.deadlines[exerciseId]
    } else {
      state.deadlines[exerciseId] = {
        deadline: deadline.trim(),
        deadlineLabel: label || formatDeadlineDisplay(deadline.trim())
      }
    }
    setStorage(STORAGE_KEY_DEADLINES, state.deadlines)
    deadlinesTrigger.value++
    cloudSync.pushDeadlines(state.deadlines).catch(() => {})
  },

  clearAllDeadlines() {
    state.deadlines = {}
    setStorage(STORAGE_KEY_DEADLINES, state.deadlines)
    deadlinesTrigger.value++
    cloudSync.pushDeadlines({}).catch(() => {})
    return { success: true, message: 'Toutes les échéances ont été effacées.' }
  },

  getStudentLateStatus(email: string) {
    const cleanEmail = (email || '').toLowerCase().trim()
    const studentFiles = state.submittedFiles.filter(f => (f?.userEmail || '').toLowerCase().trim() === cleanEmail)
    const overdueList: Array<{
      exerciseId: string
      shortTitle: string
      deadline: string
      daysOverdue: number
      alarmLevel: AlarmLevel
      alarmColor: string
      alarmIcon: string
    }> = []

    let daysOverdueMax = 0
    const now = new Date()

    OFFICIAL_EVALUATION_ITEMS.forEach(item => {
      const dInfo = this.getExerciseDeadline(item.id)
      if (dInfo.isDefined && dInfo.deadline) {
        const deadlineDate = parseDeadline(dInfo.deadline)
        if (deadlineDate && now.getTime() > deadlineDate.getTime()) {
          let isDone = false
          if (item.id === 'quiz') {
            isDone = state.quizAttempts.some(q => (q?.userEmail || '').toLowerCase().trim() === cleanEmail)
          } else {
            isDone = studentFiles.some(f => f.exerciseId === item.id)
          }
          if (!isDone) {
            const daysOverdue = Math.max(1, Math.floor((now.getTime() - deadlineDate.getTime()) / (1000 * 60 * 60 * 24)))
            if (daysOverdue > daysOverdueMax) daysOverdueMax = daysOverdue
            const info = getAlarmLevelInfo(daysOverdue)
            overdueList.push({
              exerciseId: item.id,
              shortTitle: item.shortTitle,
              deadline: dInfo.deadline,
              daysOverdue,
              alarmLevel: info.level,
              alarmColor: info.color,
              alarmIcon: info.icon
            })
          }
        }
      }
    })

    let highestAlarmLevel: AlarmLevel = 'none'
    if (overdueList.some(o => o.alarmLevel === 'red')) highestAlarmLevel = 'red'
    else if (overdueList.some(o => o.alarmLevel === 'bordeaux')) highestAlarmLevel = 'bordeaux'
    else if (overdueList.some(o => o.alarmLevel === 'orange')) highestAlarmLevel = 'orange'
    else if (overdueList.some(o => o.alarmLevel === 'recent')) highestAlarmLevel = 'recent'

    const hasAlarm = highestAlarmLevel === 'orange' || highestAlarmLevel === 'bordeaux' || highestAlarmLevel === 'red'
    const isLate = hasAlarm
    const lateCount = overdueList.filter(o => o.alarmLevel === 'orange' || o.alarmLevel === 'bordeaux' || o.alarmLevel === 'red').length
    const highestAlarmInfo = isLate ? getAlarmLevelInfo(daysOverdueMax) : getAlarmLevelInfo(-1)

    return {
      isLate,
      lateCount,
      daysOverdueMax,
      highestAlarmLevel,
      highestAlarmInfo,
      overdueList
    }
  },

  getAllStudentsLateStats() {
    const students = state.users.filter(u => u.role === 'student' && u.status !== 'archived')
    let lateStudentsCount = 0
    let totalOverdueItems = 0

    students.forEach(s => {
      const st = this.getStudentLateStatus(s.email)
      if (st.isLate) {
        lateStudentsCount++
        totalOverdueItems += st.lateCount
      }
    })

    return {
      totalStudents: students.length,
      lateStudentsCount,
      totalOverdueItems
    }
  },

  // ==========================================
  // SYNCHRONISATION CLOUD & MULTI-APPAREILS
  // ==========================================

  get cloudSyncState() {
    return cloudSyncState
  },

  get cloudUrl() {
    return cloudSync.getUrl()
  },

  setCloudUrl(url: string) {
    cloudSync.setUrl(url)
    state.driveWebhook = url.trim()
    setStorage(STORAGE_KEY_WEBHOOK, state.driveWebhook)
  },

  async flushPendingSync(): Promise<number> {
    if (typeof window === 'undefined' || !cloudSync.hasConfiguredUrl()) return 0
    const queue = getStorage<PendingSyncItem[]>(STORAGE_KEY_PENDING_SYNC, [])
    if (!Array.isArray(queue) || queue.length === 0) return 0

    const remaining: PendingSyncItem[] = []
    let flushedCount = 0

    for (const item of queue) {
      try {
        let ok = false
        if (item.type === 'quiz') {
          ok = await cloudSync.pushQuizAttempt(item.payload)
        } else if (item.type === 'submission') {
          ok = await cloudSync.pushSubmission(item.payload)
        } else if (item.type === 'file') {
          const idbRecord = await getFileFromIndexedDb(item.payload?.id)
          const base64Data = idbRecord?.dataUrl || ''
          if (base64Data) {
            const driveRes = await cloudSync.uploadFile({ ...item.payload, base64Data })
            if (driveRes && driveRes.success) {
              ok = true
              const target = state.submittedFiles.find(f => f.id === item.payload.id)
              if (target) {
                target.driveSynced = true
                target.driveUrl = driveRes.fileUrl
                setStorage(STORAGE_KEY_FILES, state.submittedFiles)
                saveFileToIndexedDb(target).catch(() => {})
              }
            }
          } else {
            ok = true
          }
        } else if (item.type === 'user') {
          ok = await cloudSync.pushUpdateStudent(item.payload)
        }
        if (ok) flushedCount++
        else remaining.push(item)
      } catch {
        remaining.push(item)
      }
    }

    try {
      localStorage.setItem(STORAGE_KEY_PENDING_SYNC, JSON.stringify(remaining))
    } catch {}
    return flushedCount
  },

  async syncWithCloud(): Promise<{ success: boolean; message: string; count?: number }> {
    if (!cloudSync.hasConfiguredUrl()) {
      return { success: false, message: "URL Cloud non configurée." }
    }
    if (state.currentUser && state.currentUser.email && state.currentUser.role === 'student') {
      const exists = state.users.some(u => u.email.toLowerCase() === state.currentUser!.email.toLowerCase())
      if (!exists) {
        state.users.push(state.currentUser)
        setStorage(STORAGE_KEY_USERS, state.users)
      }
    }
    await this.flushPendingSync().catch(() => 0)
    const res = await cloudSync.syncAll(state)
    if (res.success && res.data) {
      this.mergeRemoteData(res.data)
      return { success: true, message: "Données synchronisées avec succès avec le Cloud !" }
    }
    return { success: false, message: res.message || "Échec de synchronisation." }
  },

  mergeRemoteData(data: any) {
    if (!data) return

    // 1. Fusion des étudiants
    if (Array.isArray(data.users)) {
      data.users.forEach((remoteUser: User) => {
        if (!remoteUser || !remoteUser.email) return
        const cleanEmail = remoteUser.email.toLowerCase().trim()
        if (state.deletedUsers && state.deletedUsers.includes(cleanEmail)) return

        const idx = state.users.findIndex(u => (u?.email || '').toLowerCase().trim() === cleanEmail)
        const remoteHash = (remoteUser.passwordHash && /^[a-f0-9]{64}$/i.test(remoteUser.passwordHash))
          ? remoteUser.passwordHash.toLowerCase()
          : ((remoteUser.password && typeof remoteUser.password === 'string' && remoteUser.password.trim())
            ? sha256Sync(remoteUser.password.trim())
            : '')
        const remotePassSet = remoteUser.passwordSet === true || !!remoteHash
        const { password: _dropPass, ...safeRemote } = remoteUser

        if (idx >= 0) {
          const local = state.users[idx]
          const localHash = local.passwordHash || (local.password ? sha256Sync(local.password.trim()) : '')
          // Protection : ne jamais écraser un mot de passe local existant avec un champ vide
          const finalHash = remoteHash || localHash
          const finalPassSet = (local.passwordSet === true) || remotePassSet || !!finalHash
          state.users[idx] = { ...local, ...safeRemote, passwordHash: finalHash, passwordSet: finalPassSet }
          delete state.users[idx].password
        } else {
          state.users.push({ ...safeRemote, passwordHash: remoteHash, passwordSet: remotePassSet })
        }
      })
      setStorage(STORAGE_KEY_USERS, state.users)
    }

    // 2. Fusion des devoirs
    if (Array.isArray(data.submissions)) {
      data.submissions.forEach((remSub: Submission) => {
        if (!remSub || !remSub.userEmail || !remSub.exerciseId) return
        const cleanEmail = remSub.userEmail.toLowerCase().trim()
        if (state.deletedUsers && state.deletedUsers.includes(cleanEmail)) return

        const idx = state.submissions.findIndex(
          s => (s?.userEmail || '').toLowerCase().trim() === cleanEmail && s.exerciseId === remSub.exerciseId
        )
        if (idx >= 0) {
          if (new Date(remSub.submittedAt).getTime() > new Date(state.submissions[idx].submittedAt).getTime()) {
            state.submissions[idx] = remSub
          }
        } else {
          state.submissions.push(remSub)
        }
      })
      setStorage(STORAGE_KEY_SUBMISSIONS, state.submissions)
    }

    // 3. Fusion des échéances (normalisation stricte { deadline: string, deadlineLabel: string })
    if (data.deadlines && typeof data.deadlines === 'object') {
      let changed = false
      Object.keys(data.deadlines).forEach(exId => {
        const remD = data.deadlines[exId]
        if (remD) {
          const rawDate = typeof remD === 'string' ? remD : (remD.deadline || remD.dueDate || '')
          const cleanDate = typeof rawDate === 'string' ? rawDate.trim() : (rawDate ? String(rawDate).trim() : '')
          // PROTECTION CRUCIALE : Ne JAMAIS écraser une échéance locale existante avec une valeur vide reçue du cloud
          if (!cleanDate) return
          const rawLabel = typeof remD === 'object' ? (remD.deadlineLabel || remD.label || '') : ''
          const cleanLabel = typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : formatDeadlineDisplay(cleanDate)
          const current = state.deadlines[exId]
          const currentClean = typeof current === 'string' ? current : (current?.deadline || '')
          if (!current || currentClean !== cleanDate) {
            state.deadlines[exId] = {
              deadline: cleanDate,
              deadlineLabel: cleanLabel
            }
            changed = true
          }
        }
      })
      if (changed) {
        setStorage(STORAGE_KEY_DEADLINES, state.deadlines)
        deadlinesTrigger.value++
      }
    }

    // 4. Fusion des quiz
    if (Array.isArray(data.quizAttempts)) {
      data.quizAttempts.forEach((q: QuizAttempt) => {
        if (!q || !q.userEmail || !q.moduleId) return
        const cleanEmail = q.userEmail.toLowerCase().trim()
        if (state.deletedUsers && state.deletedUsers.includes(cleanEmail)) return

        const existingIdx = state.quizAttempts.findIndex(localQ =>
          localQ.id === q.id ||
          ((localQ?.userEmail || '').toLowerCase().trim() === cleanEmail && isQuizMatch(localQ.moduleId, q.moduleId) && localQ.submittedAt === q.submittedAt)
        )
        if (existingIdx === -1) {
          state.quizAttempts.push(q)
        } else if ((!state.quizAttempts[existingIdx].answers || state.quizAttempts[existingIdx].answers!.length === 0) && Array.isArray(q.answers) && q.answers.length > 0) {
          state.quizAttempts[existingIdx] = { ...state.quizAttempts[existingIdx], answers: q.answers }
        }
      })
      setStorage(STORAGE_KEY_QUIZZES, state.quizAttempts)
    }

    // 5. Fusion des évaluations
    if (data.evaluations && typeof data.evaluations === 'object') {
      Object.keys(data.evaluations).forEach(email => {
        const cleanEvalEmail = String(email).trim().toLowerCase()
        if (state.deletedUsers && state.deletedUsers.includes(cleanEvalEmail)) return
        if (data.evaluations[email]) {
          state.evaluations[cleanEvalEmail] = data.evaluations[email]
        }
      })
      setStorage(STORAGE_KEY_EVALUATIONS, state.evaluations)
    }

    // 6. Fusion des devoirs/fichiers déposés (Cloud & Drive)
    if (Array.isArray(data.files)) {
      let filesChanged = false
      data.files.forEach((remFile: any) => {
        if (!remFile || !remFile.userEmail) return
        const cleanEmail = remFile.userEmail.toLowerCase().trim()
        if (state.deletedUsers && state.deletedUsers.includes(cleanEmail)) return

        const exId = remFile.exerciseId || this.guessExerciseId(remFile.exerciseTitle || '', remFile.formattedFileName || remFile.fileName || '')
        const existingIdx = state.submittedFiles.findIndex(
          f => f.id === remFile.id || (
            (f?.userEmail || '').toLowerCase().trim() === cleanEmail &&
            f.exerciseId === exId &&
            f.submittedAt === remFile.submittedAt
          )
        )

        const fileRecord: SubmittedFile = {
          id: remFile.id || 'file-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6),
          exerciseId: exId,
          exerciseTitle: remFile.exerciseTitle || (OFFICIAL_EVALUATION_ITEMS.find(it => it.id === exId)?.title || 'Exercice'),
          userId: remFile.userId || '',
          userName: remFile.userName || cleanEmail,
          userEmail: cleanEmail,
          fileName: remFile.formattedFileName || remFile.fileName || 'devoir',
          formattedFileName: remFile.formattedFileName || remFile.fileName || 'devoir',
          fileSize: remFile.fileSize || 0,
          fileType: remFile.fileType || '',
          submittedAt: remFile.submittedAt || new Date().toISOString().replace('T', ' ').substring(0, 16),
          driveUrl: remFile.driveUrl || '',
          driveId: remFile.driveId || '',
          driveSynced: remFile.driveSynced !== false && !!remFile.driveUrl,
          evaluation: remFile.evaluation,
          dataUrl: remFile.dataUrl
        }

        if (existingIdx >= 0) {
          const prev = state.submittedFiles[existingIdx]
          state.submittedFiles[existingIdx] = {
            ...prev,
            ...fileRecord,
            originalFileName: fileRecord.originalFileName || prev.originalFileName,
            fileSize: fileRecord.fileSize || prev.fileSize,
            fileType: fileRecord.fileType || prev.fileType,
            dataUrl: fileRecord.dataUrl || prev.dataUrl,
            extractedText: (fileRecord as any).extractedText || (prev as any).extractedText,
            aiCorrection: fileRecord.aiCorrection || prev.aiCorrection,
            teacherGrade: fileRecord.teacherGrade || prev.teacherGrade,
            driveUrl: fileRecord.driveUrl || prev.driveUrl,
            driveSynced: fileRecord.driveSynced || prev.driveSynced
          }
        } else {
          state.submittedFiles.push(fileRecord)
        }
        filesChanged = true

        if (exId) {
          const p = state.progress[cleanEmail]
          if (!p) {
            state.progress[cleanEmail] = [exId]
          } else if (Array.isArray(p)) {
            if (!p.includes(exId)) p.push(exId)
          } else if (typeof p === 'object') {
            (p as any)[exId] = true
          }
        }
      })
      if (filesChanged) {
        setStorage(STORAGE_KEY_FILES, state.submittedFiles)
        setStorage(STORAGE_KEY_PROGRESS, state.progress)
      }
    }
  }
}

if (typeof window !== 'undefined') {
  // Initialisation et fusion non-destructive des données réelles certifiées
  try {
    userStore.syncFromStorage()
    localStorage.setItem('hech_prepa_data_seed_v4', 'true')
    if (cloudSync.hasConfiguredUrl()) {
      userStore.syncWithCloud().catch(() => {})
    }
  } catch (e) {
    console.warn('[userStore] Erreur auto-seed initial:', e)
  }

  window.addEventListener('online', () => {
    userStore.syncWithCloud().catch(() => {})
  })

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY_DEADLINES && event.newValue) {
      try {
        state.deadlines = JSON.parse(event.newValue)
        deadlinesTrigger.value++
      } catch (e) {}
    }
    if (event.key === STORAGE_KEY_DELETED_USERS && event.newValue) {
      try {
        state.deletedUsers = JSON.parse(event.newValue)
      } catch (e) {}
    }
    if (event.key === STORAGE_KEY_USERS || event.key === STORAGE_KEY_FILES || event.key === STORAGE_KEY_SUBMISSIONS || event.key === STORAGE_KEY_QUIZZES || event.key === STORAGE_KEY_EVALUATIONS) {
      userStore.syncFromStorage()
    }
  })
  window.addEventListener('focus', () => {
    userStore.syncFromStorage()
  })
}

