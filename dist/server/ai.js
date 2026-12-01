import { capabilities, config } from './config.js';
import { ApiError } from './http.js';
export function aiConfigured() {
    return capabilities.ai;
}
/**
 * Appel à un fournisseur compatible OpenAI. Aucune donnée n'est inventée :
 * le contexte transmis est constitué uniquement d'agrégats calculés en base.
 */
export async function askAi(messages, maxTokens = 900) {
    if (!capabilities.ai) {
        throw new ApiError(503, 'ai_not_configured', 'PayFlow AI n’est pas encore activé : la clé du fournisseur IA doit être ajoutée dans les variables d’environnement (OPENAI_API_KEY).');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);
    try {
        const response = await fetch(`${config.ai.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                authorization: `Bearer ${config.ai.apiKey}`,
            },
            body: JSON.stringify({
                model: config.ai.model,
                temperature: 0.2,
                max_tokens: maxTokens,
                messages,
            }),
            signal: controller.signal,
        });
        if (!response.ok) {
            const body = await response.text();
            console.error('[ai] erreur fournisseur', response.status, body.slice(0, 500));
            if (response.status === 401 || response.status === 403) {
                throw new ApiError(502, 'ai_auth_error', 'La clé du fournisseur IA est invalide ou expirée.');
            }
            if (response.status === 429) {
                throw new ApiError(502, 'ai_quota', 'Le quota du fournisseur IA est épuisé. Réessayez plus tard.');
            }
            throw new ApiError(502, 'ai_provider_error', 'Le fournisseur IA est momentanément indisponible.');
        }
        const payload = (await response.json());
        const content = payload.choices?.[0]?.message?.content?.trim();
        if (!content)
            throw new ApiError(502, 'ai_empty', 'Le fournisseur IA n’a renvoyé aucun contenu.');
        return content;
    }
    catch (error) {
        if (error instanceof ApiError)
            throw error;
        if (error.name === 'AbortError') {
            throw new ApiError(504, 'ai_timeout', 'Le fournisseur IA n’a pas répondu à temps.');
        }
        throw new ApiError(502, 'ai_provider_error', 'Impossible de contacter le fournisseur IA.');
    }
    finally {
        clearTimeout(timeout);
    }
}
export const SYSTEM_PROMPT = `Tu es PayFlow AI, analyste financier intégré à PayFlow (logiciel de facturation pour freelances, agences et petites entreprises).
Règles absolues :
- Utilise UNIQUEMENT les données chiffrées fournies dans le contexte. N'invente aucun montant, client, facture ou tendance.
- Si une donnée manque, dis-le explicitement plutôt que d'estimer.
- Réponds en français, de façon concise, structurée avec des titres courts et des puces.
- Tous les montants sont en euros TTC sauf mention HT.
- Termine par une recommandation actionnable.`;
