// --- Chatbot Logic ---
function initChatbot() {
    let lastTopic = null;

    const chatbotData = {
        ar: {
            welcomeMessage: `أهلاً بك في مساعد AutoParts Hub! 👋<br>عايزني أساعدك في إيه؟ اكتب الرقم المناسب:<br><br>
                1️⃣ - إزاي أرفع منتج للبيع؟<br>
                2️⃣ - إزاي أشتري قطعة أو أكلم البائع؟<br>
                3️⃣ - إزاي أبحث عن قطع غيار؟<br>
                4️⃣ - الدعم الفني وتواصل مع الإدارة.<br>
                5️⃣ - الأمان وسياسة الموقع.<br>
                6️⃣ - طرق الدفع المتوفرة.`,
            menuOptions: {
                "1": {
                    answer: "لرفع منتج، سجل دخولك أولاً، ثم اضغط على زر 'رفع منتج جديد' في الصفحة الرئيسية أو لوحة التحكم، واملاً بيانات القطعة وصورتها.",
                    detail: "تأكد من اختيار صورة واضحة وكتابة سعر مناسب ورقم واتساب صحيح لسهولة التواصل. سيظهر منتجك في الصفحة الرئيسية فوراً بعد الرفع."
                },
                "2": {
                    answer: "عند الضغط على 'شراء الآن'، سيتم فتح محادثة واتساب مباشرة مع البائع مع رسالة مجهزة باسم القطعة.",
                    detail: "هذه الميزة تسهل عليك التفاوض المباشر مع صاحب المنتج دون وسيط. تأكد من وجود تطبيق واتساب مثبت على جهازك."
                },
                "3": {
                    answer: "استخدم شريط البحث في الأعلى واكتب اسم القطعة، أو يمكنك سؤالي هنا مباشرة بكتابة 'بحث عن' وبعدها اسم القطعة.",
                    detail: "نظام البحث لدينا ذكي ويقترح عليك الكلمات بمجرد البدء في الكتابة. جرب كتابة اسم القطعة باللغة العربية أو الإنجليزية."
                },
                "4": {
                    answer: "يمكنك التواصل مع إدارة الموقع مباشرة عبر البريد الإلكتروني mahmoud.hosni.24114@gmail.com أو الاتصال بنا على 01093496054.",
                    detail: "تواصل مع محمود حسني للحصول على أي دعم فني أو استفسارات. نحن متاحون للرد على استفساركم على مدار الساعة."
                },
                "5": {
                    answer: "نحن نولي أهمية قصوى للأمان. جميع بياناتك مشفرة، وكلمات المرور لا تُخزن بشكل نصي، واتصالك بالموقع محمي بالكامل.",
                    detail: "نستخدم بروتوكولات حماية متطورة (Helmet & Bcrypt) لضمان عدم وصول أي شخص لبياناتك الشخصية."
                },
                "6": {
                    answer: "الدفع يتم بالاتفاق المباشر بينك وبين البائع (غالباً كاش عند الاستلام). الموقع لا يتدخل في عملية الدفع حالياً.",
                    detail: "نحن مجرد وسيط يربط البائع بالمشتري. ننصح دائماً بمعاينة القطعة جيداً قبل دفع ثمنها لضمان حقك."
                }
            },
            greetings: ["اهلا", "مرحبا", "سلام", "hi", "hello", "hey", "صباح الخير", "مساء الخير", "يا بوت", "يا ذكي"],
            followups: ["وضح", "اكتر", "explain", "more", "عيد", "تاني", "اعدها", "عدها"],
            fallbacks: [
                "أنا متخصص في الرد بالأرقام لتسهيل الخدمة! اختر رقم من القائمة أو اسألني سؤالاً واضحاً.",
                "عذراً، لم أفهم ذلك. هل تود رؤية القائمة الرئيسية مرة أخرى؟ اكتب 'قائمة'.",
            ]
        },
        en: {
            welcomeMessage: `Welcome to AutoParts Hub Assistant! 👋<br>How can I help you? Type the corresponding number:<br><br>
                1️⃣ - How do I upload a product for sale?<br>
                2️⃣ - How do I buy a part or contact the seller?<br>
                3️⃣ - How do I search for spare parts?<br>
                4️⃣ - Technical support and contact management.<br>
                5️⃣ - Security and site policy.<br>
                6️⃣ - Available payment methods.`,
            menuOptions: {
                "1": {
                    answer: "To upload a product, log in first, then click 'Upload New Product' on the home page or dashboard, and fill in the part details and photo.",
                    detail: "Make sure to choose a clear photo and write a suitable price and a correct WhatsApp number for easy communication. Your product will appear on the home page immediately after uploading."
                },
                "2": {
                    answer: "When you click 'Buy Now', a WhatsApp chat will open directly with the seller with a message prepared with the part name.",
                    detail: "This feature makes it easy for you to negotiate directly with the product owner without a middleman. Make sure you have the WhatsApp application installed on your device."
                },
                "3": {
                    answer: "Use the search bar at the top and type the part name, or you can ask me directly here by typing 'Search for' followed by the part name.",
                    detail: "Our search system is smart and suggests words as soon as you start typing. Try typing the part name in Arabic or English."
                },
                "4": {
                    answer: "You can contact the site management directly via email mahmoud.hosni.24114@gmail.com or call us at 01093496054.",
                    detail: "Contact Mahmoud Hosni for any technical support or inquiries. We are available to answer your inquiries around the clock."
                },
                "5": {
                    answer: "We place the utmost importance on security. All your data is encrypted, passwords are not stored as text, and your connection to the site is fully protected.",
                    detail: "We use advanced protection protocols (Helmet & Bcrypt) to ensure that no one can access your personal data."
                },
                "6": {
                    answer: "Payment is made by direct agreement between you and the seller (usually cash on delivery). The site does not interfere in the payment process currently.",
                    detail: "We are just a middleman connecting the seller to the buyer. We always recommend inspecting the part well before paying for it to ensure your rights."
                }
            },
            greetings: ["hi", "hello", "hey", "welcome", "bot", "smart", "morning", "evening"],
            followups: ["explain", "more", "detail", "repeat", "again"],
            fallbacks: [
                "I specialize in responding by numbers to facilitate the service! Choose a number from the list or ask me a clear question.",
                "Sorry, I didn't understand that. Would you like to see the main menu again? Type 'menu'.",
            ]
        }
    };

    // Get current data based on language
    const getData = () => chatbotData[currentLang || 'ar'];

    const chatWindow = document.getElementById('chatbotWindow');
    const chatInput = document.getElementById('chatInput');
    const chatBody = document.getElementById('chatBody');
    const sendBtn = document.getElementById('chatSend');
    const toggleBtn = document.getElementById('chatbotToggle');
    const closeChatBtn = document.getElementById('closeChat');

    if (!toggleBtn) return;

    toggleBtn.addEventListener('click', () => {
        const isVisible = chatWindow.style.display === 'flex';
        chatWindow.style.display = isVisible ? 'none' : 'flex';
        if (!isVisible) {
            chatInput.focus();
            if (chatBody.children.length <= 1) {
                addMessage(getData().welcomeMessage, 'bot', true);
            }
        }
    });

    if (closeChatBtn) {
        closeChatBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            chatWindow.style.display = 'none';
        });
    }

    function addMessage(text, type, isHtml = false) {
        const msg = document.createElement('div');
        msg.className = `chat-msg ${type}`;
        if (isHtml) msg.innerHTML = text;
        else msg.textContent = text;
        chatBody.appendChild(msg);
        chatBody.scrollTop = chatBody.scrollHeight;
    }

    function showTypingIndicator() {
        const typing = document.createElement('div');
        typing.className = 'chat-msg bot typing';
        typing.id = 'typingIndicator';
        typing.innerHTML = '<span>.</span><span>.</span><span>.</span>';
        chatBody.appendChild(typing);
        chatBody.scrollTop = chatBody.scrollHeight;
        return typing;
    }

    async function handleChat() {
        const data = getData();
        const rawText = chatInput.value.trim();
        if (!rawText) return;
        const text = rawText.toLowerCase();

        addMessage(rawText, 'user');
        chatInput.value = '';

        const typing = showTypingIndicator();

        setTimeout(() => {
            typing.remove();

            // 1. Menu Selection (Numbers)
            if (data.menuOptions[text]) {
                lastTopic = text;
                addMessage(data.menuOptions[text].answer, 'bot');
                setTimeout(() => {
                    addMessage(currentLang === 'en' ? "Need more details about this?" : "تحب تعرف تفاصيل أكتر عن الموضوع ده؟", 'bot');
                }, 600);
                return;
            }

            // 2. Follow-ups
            if (lastTopic && data.followups.some(f => text.includes(f))) {
                addMessage(data.menuOptions[lastTopic].detail, 'bot');
                lastTopic = null;
                return;
            }

            // 3. Greetings
            if (data.greetings.some(g => text.includes(g))) {
                addMessage(data.welcomeMessage, 'bot', true);
                return;
            }

            // 4. Menu keywords
            if (text === 'menu' || text === 'قائمة' || text === 'ساعدني' || text === 'help') {
                addMessage(data.welcomeMessage, 'bot', true);
                return;
            }

            // 5. Product Search Logic
            if (text.includes('بحث عن') || text.includes('search for') || text.includes('محتاج') || text.includes('want')) {
                const query = text.replace(/بحث عن|search for|محتاج|want/g, '').trim();
                if (query) {
                    addMessage(currentLang === 'en' ? `Searching for "${query}"...` : `جاري البحث عن "${query}"...`, 'bot');
                    setTimeout(() => {
                        window.location.href = `product.html?search=${encodeURIComponent(query)}`;
                    }, 1000);
                } else {
                    addMessage(currentLang === 'en' ? "What are you looking for exactly?" : "عايز تبحث عن إيه بالظبط؟ اكتب اسم القطعة.", 'bot');
                }
                return;
            }

            // 6. Fallback
            const fallbackMsg = data.fallbacks[Math.floor(Math.random() * data.fallbacks.length)];
            addMessage(fallbackMsg, 'bot');
        }, 1000);
    }

    sendBtn.addEventListener('click', handleChat);
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleChat();
    });
}

// Initialize on DOM load
document.addEventListener('DOMContentLoaded', initChatbot);
