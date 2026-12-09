/* ============================================================
   Архитектор на Claude Code — interactions
   ============================================================ */

(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(pointer: fine)").matches;

  /* ---------- Scroll progress + header state ---------- */

  const header = $(".site-header");
  const progressBar = $(".scroll-progress span");
  const mobileCta = $(".mobile-cta");
  let scrollQueued = false;

  const updateScrollUI = () => {
    const scrollY = window.scrollY || window.pageYOffset;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docHeight > 0 ? Math.min(scrollY / docHeight, 1) : 0;

    if (progressBar) progressBar.style.width = `${progress * 100}%`;
    if (header) header.classList.toggle("scrolled", scrollY > 18);
    if (mobileCta) mobileCta.classList.toggle("is-visible", scrollY > 620);

    scrollQueued = false;
  };

  const requestScrollUI = () => {
    if (!scrollQueued) {
      scrollQueued = true;
      window.requestAnimationFrame(updateScrollUI);
    }
  };

  window.addEventListener("scroll", requestScrollUI, { passive: true });
  window.addEventListener("resize", requestScrollUI);
  updateScrollUI();

  /* ---------- Reveal on scroll ---------- */

  const revealItems = $$(".reveal");

  if ("IntersectionObserver" in window && !reduceMotion) {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -7% 0px" }
    );

    revealItems.forEach((el) => revealObserver.observe(el));
  } else {
    revealItems.forEach((el) => el.classList.add("is-visible"));
  }

  /* ---------- Animated counters ---------- */

  const counters = $$("[data-count]");
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  const animateCounter = (el) => {
    const target = Number(el.dataset.count);
    if (!Number.isFinite(target)) return;

    if (reduceMotion) {
      el.textContent = String(target);
      return;
    }

    const duration = 1500;
    const start = performance.now();

    const tick = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      el.textContent = String(Math.round(easeOutCubic(progress) * target));
      if (progress < 1) requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  };

  if ("IntersectionObserver" in window) {
    const counterObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animateCounter(entry.target);
            counterObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.5 }
    );

    counters.forEach((el) => {
      el.textContent = "0";
      counterObserver.observe(el);
    });
  } else {
    counters.forEach((el) => {
      el.textContent = el.dataset.count;
    });
  }

  /* ---------- Countdown ---------- */

  const countdownRoot = $("[data-countdown]");
  const targetDate = new Date("2026-11-20T10:00:00+03:00").getTime();

  if (countdownRoot) {
    const units = {
      days: countdownRoot.querySelector('[data-unit="days"]'),
      hours: countdownRoot.querySelector('[data-unit="hours"]'),
      minutes: countdownRoot.querySelector('[data-unit="minutes"]'),
      seconds: countdownRoot.querySelector('[data-unit="seconds"]'),
    };

    const pad = (value) => String(value).padStart(2, "0");

    const tick = () => {
      const diff = Math.max(targetDate - Date.now(), 0);
      const totalSeconds = Math.floor(diff / 1000);
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      if (units.days) units.days.textContent = pad(days);
      if (units.hours) units.hours.textContent = pad(hours);
      if (units.minutes) units.minutes.textContent = pad(minutes);
      if (units.seconds) units.seconds.textContent = pad(seconds);
    };

    tick();
    window.setInterval(tick, 1000);
  }

  /* ---------- Parallax ---------- */

  const parallaxItems = $$("[data-parallax]").map((el) => ({
    el,
    speed: Number(el.dataset.parallax) || 0,
  }));

  if (!reduceMotion && parallaxItems.length) {
    let ticking = false;

    const updateParallax = () => {
      const viewportCenter = window.innerHeight / 2;

      parallaxItems.forEach(({ el, speed }) => {
        const rect = el.getBoundingClientRect();
        const elementCenter = rect.top + rect.height / 2;
        const offset = (elementCenter - viewportCenter) * speed;
        el.style.translate = `0px ${offset.toFixed(2)}px`;
      });

      ticking = false;
    };

    const requestParallax = () => {
      if (!ticking && window.innerWidth > 720) {
        ticking = true;
        window.requestAnimationFrame(updateParallax);
      }
    };

    window.addEventListener("scroll", requestParallax, { passive: true });
    window.addEventListener("resize", requestParallax);
    updateParallax();
  }

  /* ---------- Hero 3D tilt ---------- */

  const heroVisual = $(".hero-visual");
  const workspace = $(".workspace");

  if (heroVisual && workspace && finePointer && !reduceMotion) {
    const maxTilt = 5.5;

    heroVisual.addEventListener("pointermove", (event) => {
      const rect = heroVisual.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;

      workspace.style.transform = `rotateX(${(-y * maxTilt).toFixed(2)}deg) rotateY(${(x * maxTilt).toFixed(2)}deg) rotate(-1.4deg)`;
    });

    heroVisual.addEventListener("pointerleave", () => {
      workspace.style.transform = "rotateX(0deg) rotateY(0deg) rotate(-1.4deg)";
    });
  }

  /* ---------- Mobile menu ---------- */

  const menuToggle = $(".menu-toggle");
  const mobileMenu = $(".mobile-menu");

  const closeMenu = () => {
    if (!menuToggle || !mobileMenu) return;
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Открыть меню");
    mobileMenu.classList.remove("is-open");
  };

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener("click", () => {
      const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
      menuToggle.setAttribute("aria-expanded", String(!isOpen));
      menuToggle.setAttribute("aria-label", isOpen ? "Открыть меню" : "Закрыть меню");
      mobileMenu.classList.toggle("is-open", !isOpen);
    });

    $$("a, button", mobileMenu).forEach((link) => {
      link.addEventListener("click", closeMenu);
    });

    document.addEventListener("click", (event) => {
      if (
        mobileMenu.classList.contains("is-open") &&
        !mobileMenu.contains(event.target) &&
        !menuToggle.contains(event.target)
      ) {
        closeMenu();
      }
    });
  }

  /* ---------- FAQ accordion ---------- */

  const faqItems = $$(".faq-item");

  faqItems.forEach((item) => {
    item.addEventListener("toggle", () => {
      if (!item.open) return;
      faqItems.forEach((other) => {
        if (other !== item) other.open = false;
      });
    });
  });

  /* ---------- Lead form helpers ---------- */

  const siteConfig = window.SITE_CONFIG || {};
  const formEndpoint =
    typeof siteConfig.formEndpoint === "string" ? siteConfig.formEndpoint.trim() : "";
  const consentVersion = String(siteConfig.consentVersion || "1");
  const contactConfig = siteConfig.contacts || {};
  const utmKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];

  const readUtm = () => {
    const params = new URLSearchParams(window.location.search);
    let stored = {};

    try {
      stored = JSON.parse(window.sessionStorage.getItem("site_utm") || "{}") || {};
    } catch (error) {
      stored = {};
    }

    utmKeys.forEach((key) => {
      const value = params.get(key);
      if (value) stored[key] = value.slice(0, 200);
    });

    try {
      window.sessionStorage.setItem("site_utm", JSON.stringify(stored));
    } catch (error) {
      /* sessionStorage может быть недоступен — не критично */
    }

    return utmKeys
      .filter((key) => stored[key])
      .map((key) => `${key}=${stored[key]}`)
      .join("&");
  };

  const setupFallbackContacts = () => {
    const email = String(contactConfig.email || "").trim();
    const phone = String(contactConfig.phone || "").trim();
    const telegram = String(contactConfig.telegram || "").trim();

    const emailLink = $("[data-fallback-email]");
    const phoneLink = $("[data-fallback-phone]");
    const telegramLink = $("[data-fallback-telegram]");

    if (emailLink) {
      if (email) {
        emailLink.href = `mailto:${email}`;
        emailLink.textContent = email;
      } else {
        emailLink.hidden = true;
      }
    }

    if (phoneLink) {
      if (phone) {
        phoneLink.href = `tel:${phone.replace(/[^\d+]/g, "")}`;
        phoneLink.textContent = contactConfig.phoneLabel || phone;
      } else {
        phoneLink.hidden = true;
      }
    }

    if (telegramLink) {
      if (telegram) {
        telegramLink.href = telegram;
      } else {
        telegramLink.hidden = true;
      }
    }
  };

  setupFallbackContacts();

  const privacyUrl = String(siteConfig.privacyUrl || "privacy.html").trim() || "privacy.html";
  $$('a[href="privacy.html"]').forEach((link) => {
    link.href = privacyUrl;
  });

  /* ---------- Modal ---------- */

  const modal = $("#enroll-modal");
  const modalDialog = modal ? $(".modal-dialog", modal) : null;
  const formWrap = $("[data-modal-form-wrap]");
  const successWrap = $("[data-modal-success]");
  const form = $("[data-modal-form]");
  const formError = $("[data-form-error]");
  const fallbackBlock = $("[data-form-fallback]");
  const submitButton = form ? form.querySelector('button[type="submit"]') : null;
  const submitLabel = form ? form.querySelector("[data-submit-label]") : null;
  const defaultSubmitLabel = submitLabel ? submitLabel.textContent : "";
  let lastFocused = null;

  if (modal && modalDialog && formWrap && successWrap && form) {
    const clearFormError = () => {
      if (!formError) return;
      formError.textContent = "";
      formError.classList.remove("is-visible");
    };

    const showFormError = (message, field) => {
      if (formError) {
        formError.textContent = message;
        formError.classList.add("is-visible");
      }
      if (fallbackBlock) fallbackBlock.hidden = true;
      if (field && typeof field.focus === "function") field.focus();
    };

    const setSubmitting = (isSubmitting) => {
      if (submitButton) {
        submitButton.disabled = isSubmitting;
        submitButton.classList.toggle("is-loading", isSubmitting);
      }
      if (submitLabel) {
        submitLabel.textContent = isSubmitting ? "Отправляем…" : defaultSubmitLabel;
      }
    };

    const showSuccess = () => {
      setSubmitting(false);
      formWrap.hidden = true;
      successWrap.hidden = false;
      modalDialog.scrollTop = 0;

      const successHeading = successWrap.querySelector("h2");
      if (successHeading) {
        successHeading.setAttribute("tabindex", "-1");
        successHeading.focus();
      }
    };

    const openModal = () => {
      lastFocused = document.activeElement;
      modal.classList.add("is-open");
      modal.setAttribute("aria-hidden", "false");
      document.body.classList.add("modal-open");
      closeMenu();
      clearFormError();

      window.setTimeout(() => {
        const firstInput = form.querySelector('input[name="name"]');
        if (firstInput) firstInput.focus();
      }, 180);
    };

    const closeModal = () => {
      modal.classList.remove("is-open");
      modal.setAttribute("aria-hidden", "true");
      document.body.classList.remove("modal-open");

      window.setTimeout(() => {
        form.reset();
        setSubmitting(false);
        formWrap.hidden = false;
        successWrap.hidden = true;
        clearFormError();
        if (fallbackBlock) fallbackBlock.hidden = true;
      }, 320);

      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus();
      }
    };

    $$(".js-open-modal").forEach((button) => {
      button.addEventListener("click", openModal);
    });

    $$("[data-close-modal]").forEach((button) => {
      button.addEventListener("click", closeModal);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && modal.classList.contains("is-open")) {
        closeModal();
      }
    });

    // Simple focus trap
    modal.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const focusable = $$(
        'button:not([disabled]), [href], input:not([type="hidden"]), textarea, select, [tabindex]:not([tabindex="-1"])',
        modalDialog
      ).filter(
        (el) =>
          el.offsetParent !== null &&
          !el.closest('[aria-hidden="true"]') &&
          !el.hasAttribute("disabled")
      );

      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearFormError();

      const name = form.elements.namedItem("name");
      const contact = form.elements.namedItem("contact");
      const goal = form.elements.namedItem("goal");
      const consent = form.elements.namedItem("consent");
      const company = form.elements.namedItem("company");

      if (!name || !contact || !goal || !consent || !company) return;

      const nameValue = name.value.trim();
      const contactValue = contact.value.trim();
      const goalValue = goal.value.trim();

      if (nameValue.length < 2) {
        showFormError("Напиши, пожалуйста, своё имя.", name);
        return;
      }

      if (contactValue.length < 3) {
        showFormError("Оставь Telegram или e-mail — без контакта мы не сможем связаться.", contact);
        return;
      }

      if (!consent.checked) {
        showFormError("Поставь галочку согласия на обработку персональных данных.", consent);
        return;
      }

      // Honeypot заполнен — это бот. Показываем успех, но никуда не отправляем.
      if (company.value.trim()) {
        showSuccess();
        return;
      }

      setSubmitting(true);

      const payload = {
        name: nameValue,
        contact: contactValue,
        goal: goalValue,
        consent: "yes",
        consent_version: consentVersion,
        page: window.location.href.split("#")[0].slice(0, 500),
        referrer: (document.referrer || "").slice(0, 500),
        utm: readUtm(),
        source: "site-modal",
      };

      try {
        if (!formEndpoint) {
          console.warn(
            "[lead-form] SITE_CONFIG.formEndpoint не задан — заявка не отправлена (демо-режим). Укажите URL Apps Script в config.js."
          );
          await new Promise((resolve) => window.setTimeout(resolve, 650));
        } else {
          const body = new URLSearchParams();
          Object.keys(payload).forEach((key) => body.set(key, payload[key]));

          // no-cors + form-urlencoded: простой запрос без preflight,
          // который стабильно принимает Google Apps Script.
          await fetch(formEndpoint, {
            method: "POST",
            mode: "no-cors",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            },
            body: body.toString(),
          });
        }

        showSuccess();
      } catch (error) {
        console.error("[lead-form] Не удалось отправить заявку", error);
        setSubmitting(false);
        showFormError(
          "Не удалось отправить заявку. Проверь соединение и попробуй ещё раз — или напиши нам напрямую.",
          null
        );
        if (fallbackBlock) fallbackBlock.hidden = false;
      }
    });

    form.addEventListener("input", clearFormError);
    form.addEventListener("change", clearFormError);
  }

  /* ---------- Smooth close mobile menu on resize ---------- */

  window.addEventListener("resize", () => {
    if (window.innerWidth > 960) closeMenu();
  });

  /* ---------- Safety net: reveal above-the-fold content ---------- */

  window.addEventListener("load", () => {
    window.setTimeout(() => {
      revealItems.forEach((el) => {
        if (el.classList.contains("is-visible")) return;
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight && rect.bottom > 0) {
          el.classList.add("is-visible");
        }
      });
    }, 350);
  });
})();
