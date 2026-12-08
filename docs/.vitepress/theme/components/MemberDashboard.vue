<script setup>
import { ref, computed, onMounted } from 'vue'
import { withBase } from 'vitepress'
import { 
  userStore, 
  OFFICIAL_EVALUATION_ITEMS, 
  ALL_QUIZ_MODULES, 
  formatDeadlineDisplay, 
  getAlarmLevelInfo, 
  parseDeadline,
  EXERCISE_DOCS_DATA,
  isQuizMatch
} from '../stores/userStore'

const currentUser = computed(() => userStore.currentUser)

// États d'authentification
const loginEmail = ref('')
const loginPassword = ref('')
const regFirst = ref('')
const regLast = ref('')
const regEmail = ref('')
const regPassword = ref('')
const loginMsg = ref('')
const isAuthenticating = ref(false)
const authFeedbackMessage = ref('')

// Vues d'authentification : 'login' | 'first-login' | 'forgot-password' | 'reset-code'
const authViewMode = ref('login')
const authPendingUser = ref(null)
const initialPassword = ref('')
const confirmInitialPassword = ref('')
const initialPassFeedback = ref('')

const forgotEmail = ref('')
const recoveryCode = ref('')
const newRecoveredPassword = ref('')
const confirmRecoveredPassword = ref('')
const recoverySimulatedCode = ref('')
const recoveryFeedback = ref('')

// Modal de changement de mot de passe en cours de session
const showChangePassModal = ref(false)
const oldPasswordCurrent = ref('')
const newPasswordCurrent = ref('')
const confirmPasswordCurrent = ref('')
const changePassFeedback = ref({ type: '', message: '' })

// Onglet actif du dashboard membre
const activeTab = ref('exercises') // 'exercises' | 'quizzes' | 'evaluation' | 'files'

// Dépôt de fichiers individualisé par exercice
const exerciseUploadFiles = ref({})
const exerciseUploadFeedbacks = ref({})
const exerciseUploading = ref({})

// Modal d'aperçu de l'évaluation IA
const selectedAiModalFile = ref(null)

onMounted(() => {
  userStore.syncFromStorage()
  userStore.syncWithCloud().catch(() => {})
})

const exercisesList = computed(() => {
  return OFFICIAL_EVALUATION_ITEMS.filter(item => item.category === 'exercice' || item.category === 'final')
})

const quizList = computed(() => {
  return ALL_QUIZ_MODULES
})

const studentFiles = computed(() => {
  return userStore.getUserFiles()
})

const studentEvaluation = computed(() => {
  if (!currentUser.value) return null
  return userStore.getStudentEvaluation(currentUser.value.email)
})

const studentQuizAttempts = computed(() => {
  if (!currentUser.value) return []
  const user = userStore.findUserByQuery(currentUser.value.email)
  const allowed = new Set([currentUser.value.email.toLowerCase().trim()])
  if (user && user.email) allowed.add(user.email.toLowerCase().trim())
  if (user && user.aliases && Array.isArray(user.aliases)) {
    for (const a of user.aliases) {
      if (a) allowed.add(a.toLowerCase().trim())
    }
  }
  return userStore.quizAttempts.filter(q => q && q.userEmail && allowed.has(q.userEmail.toLowerCase().trim()))
})

// ==========================================
// AUTHENTIFICATION & SÉCURITÉ MULTI-APPAREILS
// ==========================================

async function handleLogin() {
  loginMsg.value = ''
  const clean = loginEmail.value.trim().toLowerCase()
  if (!clean) {
    loginMsg.value = 'Veuillez saisir votre adresse email.'
    return
  }

  // Si un mot de passe est déjà saisi, tenter directement l'authentification
  if (loginPassword.value) {
    let directRes = userStore.loginStudentWithPassword(clean, loginPassword.value)
    if (directRes.success) {
      loginMsg.value = ''
      loginPassword.value = ''
      userStore.syncWithCloud().catch(() => {})
      return
    }
  }

  isAuthenticating.value = true
  authFeedbackMessage.value = 'Vérification du compte...'

  // 1. Vérifier le statut du compte localement d'abord
  let status = userStore.checkStudentStatus(clean)
  
  // Si le compte est totalement inconnu localement, chercher en ligne (pour un compte créé sur un autre appareil)
  if (!status.exists) {
    authFeedbackMessage.value = 'Recherche de votre compte en ligne...'
    const fetched = await userStore.findOrFetchStudent(clean, true)
    if (fetched) {
      status = userStore.checkStudentStatus(clean)
    }
  }

  isAuthenticating.value = false
  authFeedbackMessage.value = ''

  if (!status.exists) {
    loginMsg.value = "Aucun compte trouvé avec cette adresse email. Vérifiez votre saisie ou inscrivez-vous ci-dessous."
    return
  }

  // Première connexion sans mot de passe encore défini -> Accès immédiat à la configuration du mot de passe
  if (!status.passwordSet && !loginPassword.value) {
    authPendingUser.value = status.user
    authViewMode.value = 'first-login'
    return
  }

  if (!loginPassword.value) {
    loginMsg.value = 'Veuillez saisir votre mot de passe.'
    return
  }

  let res = userStore.loginStudentWithPassword(clean, loginPassword.value)
  if (!res.success) {
    // Si échec local, interroger le Cloud avec court délai au cas où le mot de passe aurait été changé ailleurs
    isAuthenticating.value = true
    authFeedbackMessage.value = 'Vérification du mot de passe auprès du serveur...'
    const refreshed = await userStore.findOrFetchStudent(clean, true)
    isAuthenticating.value = false
    authFeedbackMessage.value = ''
    if (refreshed) {
      res = userStore.loginStudentWithPassword(clean, loginPassword.value)
    }
  }

  if (!res.success) {
    if (res.requireInitialPassword) {
      authPendingUser.value = res.user
      authViewMode.value = 'first-login'
    } else {
      loginMsg.value = res.message || 'Mot de passe incorrect.'
    }
  } else {
    loginMsg.value = ''
    loginPassword.value = ''
    userStore.syncWithCloud().catch(() => {})
  }
}

async function handleRegister() {
  loginMsg.value = ''
  if (!regFirst.value.trim() || !regLast.value.trim() || !regEmail.value.trim()) {
    loginMsg.value = 'Tous les champs sont obligatoires.'
    return
  }
  if (regPassword.value.trim() && regPassword.value.trim().length < 4) {
    loginMsg.value = 'Le mot de passe doit comporter au moins 4 caractères.'
    return
  }
  const res = userStore.register(regFirst.value, regLast.value, regEmail.value)
  if (!res.success) {
    loginMsg.value = res.message || "Erreur lors de l'inscription."
    return
  }
  if (regPassword.value.trim()) {
    userStore.setInitialPassword(regEmail.value, regPassword.value, regPassword.value)
  } else {
    userStore.syncWithCloud().catch(() => {})
  }
}

function handleSetInitialPassword() {
  if (!authPendingUser.value) return
  initialPassFeedback.value = ''

  const res = userStore.setInitialPassword(
    authPendingUser.value.email,
    initialPassword.value,
    confirmInitialPassword.value
  )

  if (res.success) {
    alert("Votre mot de passe a été configuré avec succès ! Bienvenue sur votre espace.")
    authViewMode.value = 'login'
    authPendingUser.value = null
    initialPassword.value = ''
    confirmInitialPassword.value = ''
  } else {
    initialPassFeedback.value = res.message
  }
}

function handleStartForgotPassword() {
  forgotEmail.value = loginEmail.value || ''
  recoveryFeedback.value = ''
  recoverySimulatedCode.value = ''
  authViewMode.value = 'forgot-password'
}

function handleRequestRecoveryCode() {
  if (!forgotEmail.value) {
    recoveryFeedback.value = "Veuillez renseigner votre adresse email."
    return
  }
  const res = userStore.requestPasswordRecovery(forgotEmail.value)
  if (res.success) {
    recoverySimulatedCode.value = res.code
    recoveryFeedback.value = res.message
    authViewMode.value = 'reset-code'
  } else {
    recoveryFeedback.value = res.message
  }
}

function handleResetPasswordWithCode() {
  if (!forgotEmail.value || !recoveryCode.value || !newRecoveredPassword.value) {
    alert("Veuillez renseigner le code et le nouveau mot de passe.")
    return
  }
  const res = userStore.resetPasswordWithCode(
    forgotEmail.value,
    recoveryCode.value,
    newRecoveredPassword.value,
    confirmRecoveredPassword.value
  )
  if (res.success) {
    alert("Votre mot de passe a été réinitialisé avec succès ! Vous pouvez maintenant vous connecter.")
    authViewMode.value = 'login'
    recoveryCode.value = ''
    newRecoveredPassword.value = ''
    confirmRecoveredPassword.value = ''
    recoverySimulatedCode.value = ''
  } else {
    alert(res.message)
  }
}

function handleChangePasswordInSession() {
  changePassFeedback.value = { type: '', message: '' }
  if (!currentUser.value) return

  const res = userStore.changeStudentPassword(
    currentUser.value.email,
    oldPasswordCurrent.value,
    newPasswordCurrent.value,
    confirmPasswordCurrent.value
  )

  if (res.success) {
    changePassFeedback.value = { type: 'success', message: res.message }
    setTimeout(() => {
      showChangePassModal.value = false
      oldPasswordCurrent.value = ''
      newPasswordCurrent.value = ''
      confirmPasswordCurrent.value = ''
      changePassFeedback.value = { type: '', message: '' }
    }, 2000)
  } else {
    changePassFeedback.value = { type: 'error', message: res.message }
  }
}

function handleLogout() {
  userStore.logout()
}

// ==========================================
// DÉPÔT DE FICHIERS ET GESTION DES DEVOIRS
// ==========================================

function getFileForExercise(exId) {
  const matched = studentFiles.value.filter(f => f && f.exerciseId === exId)
  return matched.length > 0 ? matched[matched.length - 1] : null
}

function downloadFile(file) {
  if (!file) return
  userStore.downloadSubmittedFile(file)
}

function getFeedbackForExercise(exId) {
  return userStore.getExerciseFeedback(exId)
}

function getExerciseDeadlineInfo(exId) {
  return userStore.getExerciseDeadline(exId)
}

function getExerciseLateAlert(exId) {
  if (getFileForExercise(exId)) return null
  const d = userStore.getExerciseDeadline(exId)
  if (!d || !d.isDefined || !d.deadline) return null

  const deadlineDate = parseDeadline(d.deadline)
  if (!deadlineDate) return null
  const now = new Date()
  if (now <= deadlineDate) return null

  const daysLate = Math.max(1, Math.floor((now.getTime() - deadlineDate.getTime()) / (1000 * 60 * 60 * 24)))
  if (daysLate < 7) return null
  const alarmInfo = getAlarmLevelInfo(daysLate)
  return {
    daysLate,
    alarmInfo
  }
}

function onExerciseFileChange(event, exId) {
  if (!exerciseUploadFeedbacks.value) exerciseUploadFeedbacks.value = {}
  exerciseUploadFeedbacks.value[exId] = { type: '', message: '' }
  const file = event.target.files?.[0]
  if (file) {
    if (!exerciseUploadFiles.value) exerciseUploadFiles.value = {}
    exerciseUploadFiles.value[exId] = file
  }
}

async function handleExerciseFileUpload(exId, exTitle) {
  const file = exerciseUploadFiles.value?.[exId]
  if (!file) {
    if (!exerciseUploadFeedbacks.value) exerciseUploadFeedbacks.value = {}
    exerciseUploadFeedbacks.value[exId] = { type: 'error', message: 'Veuillez sélectionner un fichier (Excel, Word, PDF).' }
    return
  }

  if (!exerciseUploading.value) exerciseUploading.value = {}
  exerciseUploading.value[exId] = true
  exerciseUploadFeedbacks.value[exId] = { type: '', message: '' }

  try {
    const res = await userStore.uploadStudentFile(exId, exTitle, file)
    if (res.success) {
      exerciseUploadFeedbacks.value[exId] = { type: 'success', message: res.message }
      exerciseUploadFiles.value[exId] = null
      const inputEl = document.getElementById('file-input-' + exId)
      if (inputEl) inputEl.value = ''
    } else {
      exerciseUploadFeedbacks.value[exId] = { type: 'error', message: res.message }
    }
  } catch (err) {
    exerciseUploadFeedbacks.value[exId] = { type: 'error', message: 'Erreur lors du dépôt du fichier.' }
  } finally {
    exerciseUploading.value[exId] = false
  }
}

function openAiModal(file) {
  selectedAiModalFile.value = file
}

function closeAiModal() {
  selectedAiModalFile.value = null
}

function getDocData(exId) {
  return EXERCISE_DOCS_DATA[exId] || null
}

function getGoogleDocsViewUrl(docId) {
  return `https://docs.google.com/document/d/${docId}/preview`
}

function getGoogleDocsCopyUrl(docId) {
  return `https://docs.google.com/document/d/${docId}/copy`
}

function getWordDownloadUrl(fileBase) {
  return withBase(`/documents/${fileBase}`)
}
</script>

<template>
  <div style="max-width: 960px; margin: 0 auto; padding: 1.5rem 0;">
    <!-- ========================================================================= -->
    <!-- ÉCRAN DE CONNEXION / INSCRIPTION SI NON CONNECTÉ                          -->
    <!-- ========================================================================= -->
    <div v-if="!currentUser" style="padding: 2.5rem; background: var(--vp-c-bg-soft); border-radius: 16px; border: 1px solid var(--vp-c-divider); box-shadow: var(--tile-shadow);">
      <h2 style="margin-top: 0; text-align: center; color: var(--vp-c-brand-1);">
        🏃 Espace Préparateur Physique
      </h2>
      <p style="text-align: center; color: var(--vp-c-text-2); margin-bottom: 2rem;">
        Identifiez-vous pour retrouver vos travaux, suivre vos échéances et consulter vos évaluations formatives (synchronisé sur tous vos appareils).
      </p>

      <!-- VUE 1 : CONNEXION STANDARD -->
      <div v-if="authViewMode === 'login'" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 2rem;">
        <!-- Formulaire de Connexion -->
        <div style="background: var(--vp-c-bg); padding: 1.5rem; border-radius: 12px; border: 1px solid var(--vp-c-divider);">
          <h3 style="margin-top: 0;">Déjà inscrit ? Connexion</h3>
          <div style="margin-bottom: 1rem;">
            <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Email HECh ou personnel</label>
            <input 
              v-model="loginEmail" 
              type="email" 
              placeholder="ex: prepa@student.hech.be" 
              style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;"
              @keyup.enter="handleLogin"
            />
          </div>
          <div style="margin-bottom: 1rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <label style="font-size: 0.85rem; font-weight: 600;">Mot de passe</label>
              <a href="javascript:void(0)" @click="handleStartForgotPassword" style="font-size: 0.8rem; color: var(--vp-c-brand-1);">
                Mot de passe oublié ?
              </a>
            </div>
            <input 
              v-model="loginPassword" 
              type="password" 
              placeholder="Votre mot de passe" 
              style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;"
              @keyup.enter="handleLogin"
            />
          </div>
          <button 
            @click="handleLogin" 
            :disabled="isAuthenticating"
            style="width: 100%; padding: 10px; background: var(--vp-c-brand-1); color: #fff; border: none; border-radius: 8px; font-weight: 700; cursor: pointer;"
          >
            {{ isAuthenticating ? 'Vérification...' : 'Se connecter →' }}
          </button>
          <div style="font-size: 0.8rem; color: var(--vp-c-text-2); margin-top: 10px; text-align: center; background: rgba(59, 130, 246, 0.08); padding: 8px 12px; border-radius: 6px;">
            💡 Mot de passe étudiant initial par défaut : <code>etudiant2026</code>
          </div>
          <div v-if="authFeedbackMessage" style="font-size: 0.85rem; color: #0284c7; margin-top: 8px; text-align: center;">
            ⏳ {{ authFeedbackMessage }}
          </div>
        </div>

        <!-- Formulaire d'Inscription -->
        <div style="background: var(--vp-c-bg); padding: 1.5rem; border-radius: 12px; border: 1px solid var(--vp-c-divider);">
          <h3 style="margin-top: 0;">Nouveau préparateur physique ?</h3>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 1rem;">
            <div>
              <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Prénom</label>
              <input v-model="regFirst" type="text" placeholder="Marc" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
            </div>
            <div>
              <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Nom</label>
              <input v-model="regLast" type="text" placeholder="Dupont" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
            </div>
          </div>
          <div style="margin-bottom: 1rem;">
            <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Email</label>
            <input v-model="regEmail" type="email" placeholder="m.dupont@student.hech.be" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
          </div>
          <div style="margin-bottom: 1rem;">
            <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Mot de passe personnel</label>
            <input v-model="regPassword" type="password" placeholder="Minimum 4 caractères" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
          </div>
          <button 
            @click="handleRegister" 
            style="width: 100%; padding: 10px; background: #059669; color: #fff; border: none; border-radius: 8px; font-weight: 700; cursor: pointer;"
          >
            Créer mon profil étudiant
          </button>
        </div>
      </div>

      <!-- VUE 2 : PREMIÈRE CONNEXION (DÉFINITION DU MOT DE PASSE) -->
      <div v-else-if="authViewMode === 'first-login'" style="max-width: 450px; margin: 0 auto; background: var(--vp-c-bg); padding: 2rem; border-radius: 12px; border: 1px solid var(--vp-c-divider);">
        <h3 style="margin-top: 0; color: var(--vp-c-brand-1);">🔐 Première connexion détectée</h3>
        <p style="font-size: 0.9rem; color: var(--vp-c-text-2);">
          Bonjour <strong>{{ authPendingUser?.firstName }} {{ authPendingUser?.lastName }}</strong>. Veuillez choisir votre mot de passe personnel pour protéger vos devoirs et y accéder sur tous vos appareils.
        </p>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Nouveau mot de passe</label>
          <input v-model="initialPassword" type="password" placeholder="Au moins 4 caractères" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
        </div>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Confirmer le mot de passe</label>
          <input v-model="confirmInitialPassword" type="password" placeholder="Confirmez à l'identique" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
        </div>
        <div v-if="initialPassFeedback" style="color: #dc2626; font-size: 0.85rem; margin-bottom: 1rem; font-weight: 600;">
          {{ initialPassFeedback }}
        </div>
        <div style="display: flex; gap: 8px;">
          <button @click="handleSetInitialPassword" style="flex: 1; padding: 10px; background: var(--vp-c-brand-1); color: #fff; border: none; border-radius: 8px; font-weight: 700; cursor: pointer;">
            Valider mon mot de passe →
          </button>
          <button @click="authViewMode = 'login'" style="padding: 10px 14px; background: var(--vp-c-bg-soft); border: 1px solid var(--vp-c-divider); border-radius: 8px; cursor: pointer;">
            Annuler
          </button>
        </div>
      </div>

      <!-- VUE 3 : MOT DE PASSE OUBLIÉ -->
      <div v-else-if="authViewMode === 'forgot-password'" style="max-width: 450px; margin: 0 auto; background: var(--vp-c-bg); padding: 2rem; border-radius: 12px; border: 1px solid var(--vp-c-divider);">
        <h3 style="margin-top: 0;">🔑 Réinitialiser mon mot de passe</h3>
        <p style="font-size: 0.9rem; color: var(--vp-c-text-2);">
          Entrez votre adresse email. Un code de réinitialisation vous sera immédiatement généré.
        </p>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Email</label>
          <input v-model="forgotEmail" type="email" placeholder="prepa@student.hech.be" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
        </div>
        <p v-if="recoveryFeedback" style="color: #dc2626; font-size: 0.85rem; font-weight: 600;">{{ recoveryFeedback }}</p>
        <div style="display: flex; gap: 8px;">
          <button @click="handleRequestRecoveryCode" style="flex: 1; padding: 10px; background: var(--vp-c-brand-1); color: #fff; border: none; border-radius: 8px; font-weight: 700; cursor: pointer;">
            Obtenir mon code →
          </button>
          <button @click="authViewMode = 'login'" style="padding: 10px 14px; background: var(--vp-c-bg-soft); border: 1px solid var(--vp-c-divider); border-radius: 8px; cursor: pointer;">
            Retour
          </button>
        </div>
      </div>

      <!-- VUE 4 : SAISIE DU CODE ET NOUVEAU MOT DE PASSE -->
      <div v-else-if="authViewMode === 'reset-code'" style="max-width: 450px; margin: 0 auto; background: var(--vp-c-bg); padding: 2rem; border-radius: 12px; border: 1px solid var(--vp-c-divider);">
        <h3 style="margin-top: 0; color: #059669;">Code de vérification généré</h3>
        <div style="padding: 12px; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; margin-bottom: 1rem; text-align: center;">
          <small style="color: #047857; display: block;">Votre code de sécurité à 6 chiffres :</small>
          <strong style="font-size: 1.5rem; letter-spacing: 4px; color: #065f46;">{{ recoverySimulatedCode }}</strong>
        </div>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Saisissez le code</label>
          <input v-model="recoveryCode" type="text" placeholder="Code à 6 chiffres" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
        </div>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Nouveau mot de passe</label>
          <input v-model="newRecoveredPassword" type="password" placeholder="Au moins 4 caractères" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
        </div>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Confirmez le nouveau mot de passe</label>
          <input v-model="confirmRecoveredPassword" type="password" placeholder="Retapez le mot de passe" style="width: 100%; padding: 10px 12px; border: 1px solid var(--vp-c-divider); border-radius: 8px; font-size: 0.95rem;" />
        </div>
        <div style="display: flex; gap: 8px;">
          <button @click="handleResetPasswordWithCode" style="flex: 1; padding: 10px; background: #059669; color: #fff; border: none; border-radius: 8px; font-weight: 700; cursor: pointer;">
            Enregistrer et se connecter →
          </button>
          <button @click="authViewMode = 'login'" style="padding: 10px 14px; background: var(--vp-c-bg-soft); border: 1px solid var(--vp-c-divider); border-radius: 8px; cursor: pointer;">
            Annuler
          </button>
        </div>
      </div>

      <p v-if="loginMsg" style="text-align: center; color: #dc2626; font-size: 0.9rem; margin-top: 1rem; font-weight: 600;">
        {{ loginMsg }}
      </p>
    </div>

    <!-- ========================================================================= -->
    <!-- ESPACE MEMBRE CONNECTÉ                                                    -->
    <!-- ========================================================================= -->
    <div v-else>
      <!-- HEADER ÉTUDIANT -->
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid var(--vp-c-divider); flex-wrap: wrap; gap: 1rem;">
        <div>
          <h2 style="margin: 0; color: var(--vp-c-brand-1); display: flex; align-items: center; gap: 8px;">
            🏃 {{ currentUser.firstName }} {{ currentUser.lastName }}
            <span style="font-size: 0.8rem; background: #ecfdf5; color: #047857; padding: 2px 8px; border-radius: 12px; font-weight: 600;">
              Connecté(e)
            </span>
          </h2>
          <small style="color: var(--vp-c-text-2);">
            {{ currentUser.email }} • Master Préparateur Physique
          </small>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button 
            @click="showChangePassModal = true" 
            style="padding: 6px 12px; background: var(--vp-c-bg-soft); border: 1px solid var(--vp-c-divider); border-radius: 6px; font-size: 0.85rem; font-weight: 600; cursor: pointer;"
          >
            🔑 Mot de passe
          </button>
          <button 
            @click="handleLogout" 
            style="padding: 6px 12px; background: #ef4444; color: #fff; border: none; border-radius: 6px; font-size: 0.85rem; font-weight: 600; cursor: pointer;"
          >
            Déconnexion
          </button>
        </div>
      </div>

      <!-- KPI BANNER ÉTUDIANT -->
      <div v-if="studentEvaluation" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 1rem; margin-bottom: 1.5rem;">
        <div style="padding: 1rem; background: var(--vp-c-bg-soft); border-radius: 10px; border: 1px solid var(--vp-c-divider); text-align: center;">
          <small style="color: var(--vp-c-text-2); display: block; font-weight: 600;">COURS Q1 (/20)</small>
          <span style="font-size: 1.5rem; font-weight: 800; color: var(--vp-c-brand-1);">
            {{ studentEvaluation.q1.totalOutOf20 }} / 20
          </span>
          <small style="display: block; color: var(--vp-c-text-2); font-size: 0.78rem;">{{ studentEvaluation.q1.totalScore }} / 100 pts</small>
        </div>
        <div style="padding: 1rem; background: var(--vp-c-bg-soft); border-radius: 10px; border: 1px solid var(--vp-c-divider); text-align: center;">
          <small style="color: var(--vp-c-text-2); display: block; font-weight: 600;">COURS Q2 (/20)</small>
          <span style="font-size: 1.5rem; font-weight: 800; color: #0284c7;">
            {{ studentEvaluation.q2.totalOutOf20 }} / 20
          </span>
          <small style="display: block; color: var(--vp-c-text-2); font-size: 0.78rem;">{{ studentEvaluation.q2.totalScore }} / 100 pts</small>
        </div>
        <div style="padding: 1rem; background: var(--vp-c-bg-soft); border-radius: 10px; border: 1px solid var(--vp-c-divider); text-align: center;">
          <small style="color: var(--vp-c-text-2); display: block; font-weight: 600;">PROGRESSION GLOBALE</small>
          <span style="font-size: 1.5rem; font-weight: 800; color: #10b981;">
            {{ studentEvaluation.percentage }}%
          </span>
          <small style="display: block; color: var(--vp-c-text-2); font-size: 0.78rem;">{{ studentEvaluation.totalScore }} / {{ studentEvaluation.totalMax }} pts</small>
        </div>
        <div style="padding: 1rem; background: var(--vp-c-bg-soft); border-radius: 10px; border: 1px solid var(--vp-c-divider); text-align: center;">
          <small style="color: var(--vp-c-text-2); display: block; font-weight: 600;">STATUT Q1 / Q2</small>
          <span :style="{ fontSize: '1.1rem', fontWeight: '800', color: studentEvaluation.q1.isPassing ? '#10b981' : '#ea580c' }">
            Q1 : {{ studentEvaluation.q1.isPassing ? '✓ Admis' : '⏳ En cours' }}
          </span>
          <small :style="{ display: 'block', fontSize: '0.82rem', fontWeight: '700', color: studentEvaluation.q2.isPassing ? '#10b981' : '#ea580c' }">
            Q2 : {{ studentEvaluation.q2.isPassing ? '✓ Admis' : '⏳ En cours' }}
          </small>
        </div>
      </div>

      <!-- ONGLETS MEMBRE -->
      <div style="display: flex; gap: 8px; margin-bottom: 1.5rem; border-bottom: 2px solid var(--vp-c-divider); padding-bottom: 4px; overflow-x: auto;">
        <button 
          v-for="t in [
            { id: 'exercises', label: '📋 Exercices & Devoirs (8)' },
            { id: 'quizzes', label: '🧠 Quiz en ligne (6)' },
            { id: 'evaluation', label: '🏆 Relevé Officiel & Notes (/20)' },
            { id: 'files', label: '📁 Mes documents déposés' }
          ]" 
          :key="t.id"
          @click="activeTab = t.id"
          :style="{
            padding: '8px 14px',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontWeight: activeTab === t.id ? '700' : '500',
            background: activeTab === t.id ? 'var(--vp-c-brand-1)' : 'transparent',
            color: activeTab === t.id ? '#fff' : 'inherit',
            whiteSpace: 'nowrap'
          }"
        >
          {{ t.label }}
        </button>
      </div>

      <!-- ONGLET 1 : EXERCICES & DÉPÔTS (Q1 & Q2) -->
      <div v-if="activeTab === 'exercises'">
        <div
          v-for="courseGroup in [
            { key: 'Q1', label: '📘 Cours du Quadrimestre 1 (Q1) — Exercices 01 à 04', bg: '#eff6ff', border: '#bfdbfe', color: '#1e3a8a', items: exercisesList.filter(e => e.semester === 'Q1') },
            { key: 'Q2', label: '📗 Cours du Quadrimestre 2 (Q2) — Exercices 05, 05.b, 06 et 07', bg: '#ecfdf5', border: '#a7f3d0', color: '#065f46', items: exercisesList.filter(e => e.semester === 'Q2') }
          ]"
          :key="courseGroup.key"
          style="margin-bottom: 2rem;"
        >
          <div :style="{ padding: '10px 16px', borderRadius: '10px', marginBottom: '1rem', background: courseGroup.bg, border: '1px solid ' + courseGroup.border, color: courseGroup.color, fontWeight: '800', fontSize: '1.05rem' }">
            {{ courseGroup.label }}
          </div>
          <div style="display: grid; gap: 1.5rem;">
          <div 
            v-for="ex in courseGroup.items" 
            :key="ex.id"
            style="background: var(--vp-c-bg-soft); border-radius: 12px; border: 1px solid var(--vp-c-divider); padding: 1.25rem;"
          >
            <!-- BANDEAU ÉCHÉANCE & RETARD -->
            <div 
              v-if="getExerciseDeadlineInfo(ex.id).isDefined"
              :style="{
                padding: '6px 12px',
                borderRadius: '6px',
                marginBottom: '10px',
                fontSize: '0.85rem',
                fontWeight: '600',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: getExerciseLateAlert(ex.id) ? getExerciseLateAlert(ex.id).alarmInfo.bgColor : '#e0f2fe',
                color: getExerciseLateAlert(ex.id) ? getExerciseLateAlert(ex.id).alarmInfo.color : '#0369a1',
                border: '1px solid ' + (getExerciseLateAlert(ex.id) ? getExerciseLateAlert(ex.id).alarmInfo.borderColor : '#bae6fd')
              }"
            >
              <span>📅 Échéance limite : {{ getExerciseDeadlineInfo(ex.id).display }}</span>
              <span v-if="getExerciseLateAlert(ex.id)">
                {{ getExerciseLateAlert(ex.id).alarmInfo.icon }} {{ getExerciseLateAlert(ex.id).alarmInfo.badgeText }}
              </span>
            </div>

            <!-- TITRE ET PONDÉRATION -->
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.75rem;">
              <div>
                <span :style="{
                  display: 'inline-block',
                  fontSize: '0.75rem',
                  fontWeight: '700',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  marginBottom: '4px',
                  background: ex.category === 'final' ? '#fee2e2' : '#e0e7ff',
                  color: ex.category === 'final' ? '#991b1b' : '#3730a3'
                }">
                  {{ ex.category === 'final' ? 'Mission Finale' : 'Exercice Pratique' }}
                </span>
                <h3 style="margin: 0; font-size: 1.15rem;">{{ ex.title }}</h3>
              </div>
              <span style="font-weight: 700; color: var(--vp-c-brand-1); font-size: 0.95rem; white-space: nowrap;">
                {{ ex.weightPct }}% ({{ ex.maxPoints }} / 100 pts {{ ex.semester }})
              </span>
            </div>

            <!-- RESSOURCES, CONSIGNES & MODÈLES GOOGLE DOCS -->
            <div v-if="getDocData(ex.id)" style="margin-bottom: 1rem; padding: 10px 14px; background: var(--vp-c-bg); border-radius: 8px; border: 1px solid var(--vp-c-divider);">
              <div style="font-size: 0.85rem; color: var(--vp-c-text-2); margin-bottom: 8px; line-height: 1.4;">
                {{ getDocData(ex.id).description }}
              </div>
              <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
                <a 
                  :href="getGoogleDocsViewUrl(getDocData(ex.id).docId)" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; border-radius: 6px; font-size: 0.82rem; font-weight: 600; text-decoration: none;"
                >
                  📄 Ouvrir le sujet Google Docs ↗
                </a>
                <a 
                  :href="getGoogleDocsCopyUrl(getDocData(ex.id).docId)" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; border-radius: 6px; font-size: 0.82rem; font-weight: 600; text-decoration: none;"
                >
                  📋 Créer une copie Google Drive
                </a>
                <a 
                  :href="getWordDownloadUrl(getDocData(ex.id).fileBase)" 
                  download
                  style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; background: var(--vp-c-bg-soft); border: 1px solid var(--vp-c-divider); border-radius: 6px; font-size: 0.82rem; font-weight: 600; text-decoration: none; color: inherit;"
                >
                  💾 Format Word (.docx)
                </a>
                <template v-if="getDocData(ex.id).companionFiles">
                  <a 
                    v-for="cf in getDocData(ex.id).companionFiles" 
                    :key="cf.fileBase"
                    :href="withBase('/documents/' + cf.fileBase)"
                    :download="cf.downloadName || cf.fileBase"
                    style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; background: #fef3c7; color: #92400e; border: 1px solid #fde68a; border-radius: 6px; font-size: 0.82rem; font-weight: 600; text-decoration: none;"
                  >
                    {{ cf.icon }} {{ cf.name }}
                  </a>
                </template>
              </div>
            </div>

            <!-- STATUT ACTUEL & FEEDBACK ENSEIGNANT -->
            <div v-if="getFeedbackForExercise(ex.id)" style="margin-bottom: 1rem; padding: 10px 14px; background: #ecfdf5; border-radius: 8px; border: 1px solid #a7f3d0;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                <strong style="color: #065f46;">✍️ Évaluation de l'enseignant</strong>
                <span style="font-weight: 800; color: #047857; font-size: 1rem;">
                  Note : {{ getFeedbackForExercise(ex.id).score }}/20
                </span>
              </div>
              <p v-if="getFeedbackForExercise(ex.id).feedback" style="margin: 0; font-size: 0.9rem; color: #064e3b;">
                {{ getFeedbackForExercise(ex.id).feedback }}
              </p>
            </div>

            <!-- STATUT TRAVAIL NON RENDU -->
            <div v-if="!getFileForExercise(ex.id)" style="margin-bottom: 0.85rem; padding: 8px 12px; background: #fff5f5; border-radius: 8px; border: 1px solid #fed7d7; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
              <span style="font-size: 0.85rem; color: #991b1b; font-weight: 600;">
                ⏳ Devoir non encore remis • Cote automatique actuelle : 0 / {{ ex.maxPoints }} pts
              </span>
              <span style="display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 0.82rem; font-weight: 700; background: #fee2e2; color: #991b1b;">
                0 / {{ ex.maxPoints }} pts
              </span>
            </div>

            <!-- FICHIER DÉJÀ DÉPOSÉ -->
            <div v-if="getFileForExercise(ex.id)" style="margin-bottom: 1rem; padding: 10px 14px; background: var(--vp-c-bg); border-radius: 8px; border: 1px solid var(--vp-c-divider); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
              <div>
                <div v-if="getFileForExercise(ex.id).dataUrl || getFileForExercise(ex.id).driveUrl || getFileForExercise(ex.id).fileUrl" style="font-weight: 700; color: var(--vp-c-brand-1);">
                  ✓ Fichier remis : {{ getFileForExercise(ex.id).formattedFileName }}
                </div>
                <div v-else style="font-weight: 700; color: #b45309;">
                  ⚠️ Aucun fichier binaire déposé ({{ getFileForExercise(ex.id).formattedFileName }} — archive texte uniquement)
                </div>
                <small style="color: var(--vp-c-text-2);">
                  Déposé le {{ getFileForExercise(ex.id).submittedAt }} • {{ Math.round(getFileForExercise(ex.id).fileSize / 1024) }} Ko
                </small>
              </div>
              <div style="display: flex; gap: 8px;">
                <button 
                  v-if="getFileForExercise(ex.id).aiCorrection"
                  @click="openAiModal(getFileForExercise(ex.id))" 
                  style="padding: 4px 10px; background: #0284c7; color: #fff; border: none; border-radius: 6px; font-size: 0.85rem; font-weight: 600; cursor: pointer;"
                >
                  🤖 Diagnostic IA ({{ getFileForExercise(ex.id).aiCorrection.suggestedScore }}/20)
                </button>
                <button 
                <button 
                  type="button"
                  @click="userStore.downloadSubmittedFile(getFileForExercise(ex.id))" 
                  style="padding: 4px 10px; background: var(--vp-c-bg-soft); border: 1px solid var(--vp-c-divider); border-radius: 6px; font-size: 0.85rem; font-weight: 600; cursor: pointer; color: inherit;"
                  title="Télécharger le fichier original remis"
                >
                >
                  📥 Télécharger
                </button>
              </div>
            </div>

            <!-- FORMULAIRE DE DÉPÔT / NOUVEAU DÉPÔT -->
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <input 
                :id="'file-input-' + ex.id"
                type="file" 
                accept=".xlsx,.docx,.pdf,.pptx,.csv" 
                @change="onExerciseFileChange($event, ex.id)"
                style="font-size: 0.85rem;"
              />
              <button 
                @click="handleExerciseFileUpload(ex.id, ex.title)"
                :disabled="exerciseUploading[ex.id]"
                style="padding: 6px 14px; background: var(--vp-c-brand-1); color: #fff; border: none; border-radius: 6px; font-size: 0.85rem; font-weight: 700; cursor: pointer;"
              >
                {{ exerciseUploading[ex.id] ? 'Dépôt en cours...' : (getFileForExercise(ex.id) ? 'Remplacer le fichier' : 'Déposer mon travail') }}
              </button>
            </div>

            <div v-if="exerciseUploadFeedbacks[ex.id]?.message" :style="{ marginTop: '8px', fontSize: '0.85rem', fontWeight: '600', color: exerciseUploadFeedbacks[ex.id].type === 'success' ? '#059669' : '#dc2626' }">
              {{ exerciseUploadFeedbacks[ex.id].message }}
            </div>
          </div>
          </div>
        </div>
      </div>

      <!-- ONGLET 2 : QUIZ EN LIGNE -->
      <div v-if="activeTab === 'quizzes'">
        <div style="display: grid; gap: 10px;">
          <div 
            v-for="q in quizList" 
            :key="q.id"
            style="padding: 1rem; background: var(--vp-c-bg-soft); border-radius: 10px; border: 1px solid var(--vp-c-divider); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;"
          >
            <div>
              <div style="font-weight: 700;">{{ q.title }}</div>
              <small style="color: var(--vp-c-text-2);">Pondération : {{ q.maxPoints }} points (moyenne des 6 quiz = 10 pts du Q1)</small>
            </div>

            <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
              <div v-if="studentQuizAttempts.some(att => isQuizMatch(att.moduleId, q.id))" style="text-align: right;">
                <span style="font-weight: 800; color: #10b981; font-size: 1.1rem;">
                  {{ Math.max(...studentQuizAttempts.filter(att => isQuizMatch(att.moduleId, q.id)).map(a => Number(a.score) || 0)) }} / {{ q.maxPoints }} pts
                </span>
                <small style="display: block; color: #059669; font-weight: 600;">
                  ✓ Validé ({{ studentQuizAttempts.filter(att => isQuizMatch(att.moduleId, q.id)).slice(-1)[0]?.submittedAt || '' }})
                </small>
              </div>
              <span v-else style="color: #ea580c; font-size: 0.85rem; font-weight: 600;">
                ⏳ Pas encore passé
              </span>
              <a
                v-if="q.route"
                :href="withBase(q.route + '#🎯-auto-evaluation-formative')"
                style="padding: 6px 12px; background: var(--vp-c-brand-1); color: #fff; border-radius: 6px; font-size: 0.82rem; font-weight: 700; text-decoration: none;"
              >
                {{ studentQuizAttempts.some(att => isQuizMatch(att.moduleId, q.id)) ? '🔄 Revoir / Refaire' : '📝 Passer le quiz' }}
              </a>
            </div>
          </div>
        </div>
      </div>

      <!-- ONGLET 3 : RELEVÉ OFFICIEL & PONDÉRATION SUR 100 POINTS / 20 (Q1 & Q2) -->
      <div v-if="activeTab === 'evaluation'">
        <div style="background: var(--vp-c-bg-soft); border-radius: 12px; border: 1px solid var(--vp-c-divider); padding: 1.5rem; margin-bottom: 1.5rem;">
          <h3 style="margin-top: 0; color: var(--vp-c-brand-1);">🏆 Synthèse Officielle des Évaluations (Cours Q1 &amp; Cours Q2)</h3>
          <p style="font-size: 0.95rem; color: var(--vp-c-text-2); margin-bottom: 1rem;">
            La pondération est répartie sur deux cours distincts : <strong>Quadrimestre 1</strong> (Quiz + Exercices 01 à 04 = 100 pts) et <strong>Quadrimestre 2</strong> (Exercices 05 à 07 = 100 pts). Chaque total sur 100 est ramené sur 20 points.
          </p>

          <div style="padding: 12px 16px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; margin-bottom: 1.25rem; font-size: 0.9rem; color: #1e40af;">
            <strong>🤖 Note indicative de l'IA vs 👨‍🏫 Note officielle de l'enseignant :</strong>
            <p style="margin: 4px 0 0 0;">
              L'IA génère des retours formatifs et une cote indicative dès le dépôt de vos travaux afin de vous guider. <strong>Seul votre enseignant cote officiellement et valide la note définitive de vos devoirs</strong> lors de la délibération.
            </p>
          </div>

          <!-- TABLEAUX PAR QUADRIMESTRE (Q1 & Q2) -->
          <div
            v-for="course in [
              { key: 'Q1', label: '📘 Cours du Quadrimestre 1 (Q1) — Quiz &amp; Exercices 01 à 04', data: studentEvaluation?.q1 },
              { key: 'Q2', label: '📗 Cours du Quadrimestre 2 (Q2) — Exercices 05, 05.b, 06 et 07', data: studentEvaluation?.q2 }
            ]"
            :key="course.key"
            style="margin-bottom: 1.75rem;"
          >
            <h4 style="margin: 0 0 0.75rem 0; color: var(--vp-c-brand-1); font-size: 1.05rem;">{{ course.label }}</h4>
            <div style="overflow-x: auto;">
              <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem;">
                <thead>
                  <tr style="background: var(--vp-c-bg); border-bottom: 2px solid var(--vp-c-divider); text-align: left;">
                    <th style="padding: 10px 12px; border: 1px solid var(--vp-c-divider);">Composante d'Évaluation</th>
                    <th style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">Pondération</th>
                    <th style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">Statut</th>
                    <th style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">🤖 Suggestion IA</th>
                    <th style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">👨‍🏫 Note Officielle</th>
                    <th style="padding: 10px 12px; border: 1px solid var(--vp-c-divider);">Commentaire</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="it in (course.data?.items || [])" :key="it.id" :style="{ background: it.category === 'final' ? '#fdf4ff' : 'var(--vp-c-bg)' }">
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider);">
                      <strong>{{ it.title }}</strong>
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center; font-weight: 700;">
                      {{ it.maxPoints }} pts ({{ it.weightPct }}%)
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">
                      <span :style="{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '12px',
                        fontSize: '0.8rem',
                        fontWeight: '700',
                        background: it.completed ? '#ecfdf5' : (it.isOverdue ? '#fee2e2' : '#f1f5f9'),
                        color: it.completed ? '#047857' : (it.isOverdue ? '#991b1b' : '#64748b')
                      }">
                        {{ it.completed ? '✓ Rendu' : (it.isOverdue ? '⚠️ En retard' : '⏳ En attente') }}
                      </span>
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">
                      <span v-if="it.completed" style="color: #0284c7; font-weight: 700;">
                        {{ it.aiScore }} / {{ it.maxPoints }}
                      </span>
                      <span v-else style="display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 0.82rem; font-weight: 700; background: #fee2e2; color: #991b1b;" title="Exercice non rendu : 0 pt">
                        0 / {{ it.maxPoints }}
                      </span>
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">
                      <strong :style="{ fontSize: '1.05rem', color: it.completed || it.teacherScore > 0 ? 'var(--vp-c-brand-1)' : '#991b1b' }">
                        {{ it.teacherScore }} / {{ it.maxPoints }}
                      </strong>
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); font-size: 0.85rem; color: var(--vp-c-text-2);">
                      {{ it.feedback || it.aiSummary || (!it.completed ? 'Exercice non rendu (0 pt)' : 'En attente') }}
                    </td>
                  </tr>
                  <!-- LIGNE TOTAL SUR 100 -->
                  <tr style="background: #f1f5f9; font-weight: 700;">
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider);">TOTAL COURS {{ course.key }} (/100)</td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">100 pts (100%)</td>
                    <td colspan="2" style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center; color: var(--vp-c-text-2);">
                      {{ course.data?.percentage }}%
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center; font-size: 1.05rem;">
                      {{ course.data?.totalScore }} / 100
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); font-size: 0.85rem; color: var(--vp-c-text-2);">
                      Total brut {{ course.key }} sur 100 points
                    </td>
                  </tr>
                  <!-- LIGNE SUPPLÉMENTAIRE RAMENÉE SUR 20 -->
                  <tr style="background: #e0f2fe; font-weight: 800; color: #0c4a6e;">
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider);">NOTE FINALE {{ course.key }} RAMENÉE SUR 20</td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">/ 20</td>
                    <td colspan="2" style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center;">
                      {{ course.data?.isPassing ? '✓ Réussite' : '⏳ En cours / Ajourné' }}
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); text-align: center; font-size: 1.15rem;">
                      {{ course.data?.totalOutOf20 }} / 20
                    </td>
                    <td style="padding: 10px 12px; border: 1px solid var(--vp-c-divider); font-size: 0.85rem;">
                      {{ course.data?.mention }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-if="studentEvaluation?.feedback" style="margin-top: 1rem; padding: 12px 16px; background: var(--vp-c-bg); border-radius: 8px; border: 1px solid var(--vp-c-divider);">
            <strong style="font-size: 0.9rem; color: var(--vp-c-brand-1);">💬 Synthèse & Observation générale de l'enseignant :</strong>
            <p style="margin: 6px 0 0 0; font-size: 0.95rem;">{{ studentEvaluation.feedback }}</p>
          </div>
        </div>
      </div>

      <!-- ONGLET 4 : MES DOCUMENTS DÉPOSÉS -->
      <div v-if="activeTab === 'files'">
        <div v-if="studentFiles.length === 0" style="padding: 2rem; text-align: center; color: var(--vp-c-text-2);">
          Vous n'avez pas encore déposé de documents.
        </div>
        <div v-else style="display: grid; gap: 8px;">
          <div 
            v-for="f in studentFiles" 
            :key="f.id"
            style="padding: 10px 14px; background: var(--vp-c-bg-soft); border-radius: 8px; border: 1px solid var(--vp-c-divider); display: flex; justify-content: space-between; align-items: center;"
          >
            <div>
              <strong>{{ f.formattedFileName }}</strong>
              <br/>
              <small style="color: var(--vp-c-text-2);">{{ f.exerciseTitle }} • Remis le {{ f.submittedAt }}</small>
            </div>
            <button 
              type="button"
              @click="downloadFile(f)" 
              style="padding: 6px 12px; background: var(--vp-c-bg); border: 1px solid var(--vp-c-divider); border-radius: 6px; font-size: 0.85rem; font-weight: 600; cursor: pointer; color: inherit;"
              title="Télécharger ce document"
            >
              📥 Télécharger
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- MODAL DE CHANGEMENT DE MOT DE PASSE EN SESSION                            -->
    <!-- ========================================================================= -->
    <div v-if="showChangePassModal" style="position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; padding: 1rem;">
      <div style="background: var(--vp-c-bg); max-width: 440px; width: 100%; border-radius: 12px; padding: 1.5rem; border: 1px solid var(--vp-c-divider); box-shadow: 0 8px 24px rgba(0,0,0,0.2);">
        <h3 style="margin-top: 0;">🔑 Modifier mon mot de passe</h3>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Ancien mot de passe</label>
          <input v-model="oldPasswordCurrent" type="password" style="width: 100%; padding: 8px 12px; border: 1px solid var(--vp-c-divider); border-radius: 6px;" />
        </div>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Nouveau mot de passe</label>
          <input v-model="newPasswordCurrent" type="password" placeholder="Au moins 4 caractères" style="width: 100%; padding: 8px 12px; border: 1px solid var(--vp-c-divider); border-radius: 6px;" />
        </div>
        <div style="margin-bottom: 1rem;">
          <label style="display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 4px;">Confirmer le mot de passe</label>
          <input v-model="confirmPasswordCurrent" type="password" style="width: 100%; padding: 8px 12px; border: 1px solid var(--vp-c-divider); border-radius: 6px;" />
        </div>
        <p v-if="changePassFeedback.message" :style="{ color: changePassFeedback.type === 'success' ? '#059669' : '#dc2626', fontSize: '0.85rem', fontWeight: '600' }">
          {{ changePassFeedback.message }}
        </p>
        <div style="display: flex; gap: 8px; justify-content: flex-end;">
          <button @click="showChangePassModal = false" style="padding: 8px 14px; background: var(--vp-c-bg-soft); border: 1px solid var(--vp-c-divider); border-radius: 6px; cursor: pointer;">
            Annuler
          </button>
          <button @click="handleChangePasswordInSession" style="padding: 8px 14px; background: var(--vp-c-brand-1); color: #fff; border: none; border-radius: 6px; font-weight: 700; cursor: pointer;">
            Enregistrer
          </button>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- MODAL DÉTAILS ÉVALUATION IA (GRILLE CRITÉRIÉE SPORT SCIENCES)             -->
    <!-- ========================================================================= -->
    <div v-if="selectedAiModalFile && selectedAiModalFile.aiCorrection" style="position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; padding: 1rem;">
      <div style="background: var(--vp-c-bg); max-width: 720px; width: 100%; max-height: 85vh; overflow-y: auto; border-radius: 12px; padding: 1.5rem; border: 1px solid var(--vp-c-divider); box-shadow: 0 8px 24px rgba(0,0,0,0.2);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; border-bottom: 1px solid var(--vp-c-divider); padding-bottom: 0.5rem;">
          <h3 style="margin: 0; color: #0284c7; display: flex; align-items: center; gap: 8px;">
            🤖 Diagnostic Pédagogique IA
            <span style="font-size: 0.85rem; background: #e0f2fe; padding: 2px 8px; border-radius: 12px;">
              {{ selectedAiModalFile.aiCorrection.suggestedScore }}/20
            </span>
          </h3>
          <button @click="closeAiModal" style="background: none; border: none; font-size: 1.2rem; cursor: pointer;">✕</button>
        </div>

        <p style="font-size: 0.95rem; line-height: 1.5; color: var(--vp-c-text-1);">
          {{ selectedAiModalFile.aiCorrection.summary }}
        </p>

        <!-- Tableau des 6 critères -->
        <div style="overflow-x: auto; margin-bottom: 1rem;">
          <table style="width: 100%; border-collapse: collapse; font-size: 0.85rem;">
            <thead>
              <tr style="background: var(--vp-c-bg-soft); border-bottom: 2px solid var(--vp-c-divider); text-align: left;">
                <th style="padding: 8px;">Critère officiel</th>
                <th style="padding: 8px; text-align: center;">Poids</th>
                <th style="padding: 8px; text-align: center;">Niveau</th>
                <th style="padding: 8px; text-align: center;">Points</th>
                <th style="padding: 8px;">Commentaire formatif</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in selectedAiModalFile.aiCorrection.criteriaTable" :key="c.name" style="border-bottom: 1px solid var(--vp-c-divider);">
                <td style="padding: 8px; font-weight: 600;">{{ c.name }}</td>
                <td style="padding: 8px; text-align: center;">{{ c.weightPct }}%</td>
                <td style="padding: 8px; text-align: center;">
                  <span style="font-size: 0.8rem; background: var(--vp-c-bg-soft); padding: 2px 6px; border-radius: 4px; font-weight: 600;">
                    {{ c.level }}/4
                  </span>
                </td>
                <td style="padding: 8px; text-align: center; font-weight: 700; color: #0284c7;">{{ c.score }}/{{ c.maxScore }}</td>
                <td style="padding: 8px; color: var(--vp-c-text-2); font-size: 0.85rem;">{{ c.comment }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Points forts, axes d'amélioration et priorités -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 1rem;">
          <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 10px;">
            <strong style="color: #166534; display: block; margin-bottom: 6px;">💪 Points forts</strong>
            <ul style="margin: 0; padding-left: 18px; font-size: 0.85rem; color: #14532d;">
              <li v-for="s in selectedAiModalFile.aiCorrection.strengths" :key="s">{{ s }}</li>
            </ul>
          </div>
          <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 10px;">
            <strong style="color: #92400e; display: block; margin-bottom: 6px;">🎯 Pistes de progression</strong>
            <ul style="margin: 0; padding-left: 18px; font-size: 0.85rem; color: #78350f;">
              <li v-for="imp in selectedAiModalFile.aiCorrection.improvements" :key="imp">{{ imp }}</li>
            </ul>
          </div>
          <div v-if="selectedAiModalFile.aiCorrection.nextSteps?.length" style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 10px;">
            <strong style="color: #1e40af; display: block; margin-bottom: 6px;">🚀 Priorités d'action</strong>
            <ol style="margin: 0; padding-left: 18px; font-size: 0.85rem; color: #1e3a8a;">
              <li v-for="ns in selectedAiModalFile.aiCorrection.nextSteps" :key="ns">{{ ns }}</li>
            </ol>
          </div>
        </div>

        <button @click="closeAiModal" style="width: 100%; padding: 10px; background: var(--vp-c-brand-1); color: #fff; border: none; border-radius: 8px; font-weight: 700; cursor: pointer;">
          Fermer
        </button>
      </div>
    </div>
  </div>
</template>
