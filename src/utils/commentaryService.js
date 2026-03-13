/**
 * commentaryService.js
 * Handles AI Voice Commentary for CricScorer.
 * Uses built-in Web Speech API.
 */

class CommentaryService {
    constructor() {
        this.synth = window.speechSynthesis;
        this.voices = [];
        this.preferredVoice = null;
        this.enabled = false;

        // Initialize voices
        const loadVoices = () => {
            if (!this.synth) return;
            this.voices = this.synth.getVoices();
            // Prefer stable English voices
            this.preferredVoice = this.voices.find(v => 
                (v.name.includes('Google') || v.name.includes('Microsoft')) && 
                (v.lang.startsWith('en-'))
            ) || this.voices.find(v => v.lang.startsWith('en-')) || this.voices[0];
        };

        if (this.synth && this.synth.onvoiceschanged !== undefined) {
            this.synth.onvoiceschanged = loadVoices;
        }
        loadVoices();
    }

    setEnabled(status) {
        this.enabled = status;
        if (!status && this.synth) {
            this.synth.cancel();
        }
    }

    speak(text) {
        if (!this.enabled || !this.synth) return;

        // Cancel ongoing speech to prevent overlap
        this.synth.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        if (this.preferredVoice) {
            utterance.voice = this.preferredVoice;
        }
        utterance.rate = 1.2; // Increased pace as per user feedback
        utterance.pitch = 1.0;
        utterance.volume = 1.0;

        this.synth.speak(utterance);
    }

    // Main entry point for match updates
    speakMatchUpdate(match) {
        if (!this.enabled || !match || !match.innings) return;

        const currentInnings = match.innings[match.currentInningsIndex ?? 0];
        if (!currentInnings || !currentInnings.balls || currentInnings.balls.length === 0) return;

        const lastBall = currentInnings.balls[currentInnings.balls.length - 1];
        const { runs, extraType, isWicket } = lastBall;

        // 1. Wicket Announcement
        if (isWicket) {
            this.speak("Wicket! Wicket! Wicket!");
            return;
        }

        // 2. Extra Type Cases
        if (extraType === 'WD') {
            this.speak("Wide ball. One extra run.");
            return;
        }
        if (extraType === 'NB') {
            this.speak("No ball. Free hit coming up.");
            return;
        }

        // 3. Runs Announcement
        if (runs === 6) {
            this.speak("That's huge! Six runs!");
        } else if (runs === 4) {
            this.speak("That's a boundary! Four runs!");
        } else if (runs === 2) {
            this.speak("Double double double.");
        } else if (runs === 1) {
            this.speak("Single. Single. Single.");
        } else if (runs === 0) {
            this.speak("Dot ball.");
        }

        // 4. Over End Announcement
        if (currentInnings.totalBalls % 6 === 0 && currentInnings.totalBalls > 0) {
            setTimeout(() => {
                const overs = Math.floor(currentInnings.totalBalls / 6);
                this.speak(`That's the end of the over. At the end of ${overs} ${overs === 1 ? 'over' : 'overs'}, the score is ${currentInnings.totalRuns} for ${currentInnings.totalWickets}.`);
            }, 2500); // Slightly reduced delay to match pace
        }
    }
}

export const commentaryService = new CommentaryService();
