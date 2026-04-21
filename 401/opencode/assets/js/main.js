(() => {
  const data = window.siteData || {};
  const body = document.body;
  const currentPage = body.dataset.page;

  // Highlight active nav link
  document.querySelectorAll('[data-nav]').forEach((link) => {
    if (link.dataset.nav === currentPage) {
      link.classList.add('is-active');
      link.setAttribute('aria-current', 'page');
    }
  });

  // Responsive navigation toggle
  const navToggle = document.querySelector('[data-nav-toggle]');
  const nav = document.getElementById('primary-nav');
  if (navToggle && nav) {
    navToggle.addEventListener('click', () => {
      const expanded = navToggle.getAttribute('aria-expanded') === 'true';
      navToggle.setAttribute('aria-expanded', (!expanded).toString());
      nav.classList.toggle('is-open');
      document.documentElement.classList.toggle('nav-open');
    });
  }

  // Dynamic year
  const yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  // Intersection Observer for reveal animations
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  document.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));

  // Count-up animations for stats
  const stats = document.querySelectorAll('.stat__value[data-count]');
  if (stats.length) {
    const statsObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const el = entry.target;
            const target = parseInt(el.dataset.count || '0', 10);
            let current = 0;
            const duration = 1200;
            const start = performance.now();

            const tick = (now) => {
              const progress = Math.min((now - start) / duration, 1);
              current = Math.floor(progress * target);
              el.textContent = current.toString();
              if (progress < 1) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
            statsObserver.unobserve(el);
          }
        });
      },
      { threshold: 0.4 }
    );
    stats.forEach((el) => statsObserver.observe(el));
  }

  const createTagList = (tags = []) => {
    return tags
      .map((tag) => `<span class="tag">${tag}</span>`)
      .join('');
  };

  const createLinkBadges = (links = {}) => {
    return Object.entries(links)
      .map(([key, value]) => `<a class="badge" href="${value}" target="_blank" rel="noreferrer">${key}</a>`)
      .join('');
  };

  const applyTilt = (selector, strength = 16) => {
    document.querySelectorAll(selector).forEach((element) => {
      if (element.dataset.tiltAttached) return;
      element.dataset.tiltAttached = 'true';
      element.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'touch' || document.documentElement.classList.contains('reduce-motion')) {
          element.style.removeProperty('--tilt-x');
          element.style.removeProperty('--tilt-y');
          return;
        }
        const bounds = element.getBoundingClientRect();
        const offsetX = event.clientX - bounds.left - bounds.width / 2;
        const offsetY = event.clientY - bounds.top - bounds.height / 2;
        const rotateX = ((offsetY / bounds.height) * -strength).toFixed(2);
        const rotateY = ((offsetX / bounds.width) * strength).toFixed(2);
        element.style.setProperty('--tilt-x', `${rotateX}deg`);
        element.style.setProperty('--tilt-y', `${rotateY}deg`);
      });
      element.addEventListener('pointerleave', () => {
        element.style.removeProperty('--tilt-x');
        element.style.removeProperty('--tilt-y');
      });
    });
  };

  // Featured projects on home
  const featuredContainer = document.getElementById('featured-projects');
  if (featuredContainer && Array.isArray(data.featuredProjects)) {
    featuredContainer.innerHTML = data.featuredProjects
      .map(
        (project, index) => `
          <article class="project-card" data-reveal style="--delay:${index * 80}ms">
            <div class="project-card__header">
              <span class="project-card__year">${project.year}</span>
              <div class="project-card__tags">${createTagList(project.tags)}</div>
            </div>
            <h3>${project.title}</h3>
            <p>${project.blurb}</p>
            <div class="project-card__links">${createLinkBadges(project.links)}</div>
          </article>
        `
      )
      .join('');
    featuredContainer.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
    applyTilt('#featured-projects .project-card', 12);
  }

  // Home timeline snippet
  const timeline = document.getElementById('timeline');
  if (timeline && Array.isArray(data.timeline)) {
    timeline.innerHTML = data.timeline
      .map(
        (entry, index) => `
          <li class="timeline__item" data-reveal style="--delay:${index * 90}ms">
            <span class="timeline__year">${entry.year}</span>
            <h3>${entry.title}</h3>
            <p>${entry.description}</p>
            <span class="timeline__location">${entry.location}</span>
          </li>
        `
      )
      .join('');
    timeline.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  // Full timeline on about
  const fullTimeline = document.getElementById('full-timeline');
  if (fullTimeline && Array.isArray(data.fullTimeline)) {
    fullTimeline.innerHTML = data.fullTimeline
      .map(
        (entry, index) => `
          <li class="timeline__item" data-reveal style="--delay:${index * 70}ms">
            <span class="timeline__year">${entry.year}</span>
            <div class="timeline__body">
              <h3>${entry.title}</h3>
              <p>${entry.description}</p>
              <span class="timeline__location">${entry.location}</span>
            </div>
          </li>
        `
      )
      .join('');
    fullTimeline.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  // Values on about
  const valuesList = document.getElementById('values-list');
  if (valuesList && Array.isArray(data.values)) {
    valuesList.innerHTML = data.values
      .map(
        (value, index) => `
          <article class="pillar" data-reveal style="--delay:${index * 80}ms">
            <h3>${value.title}</h3>
            <p>${value.description}</p>
          </article>
        `
      )
      .join('');
    valuesList.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  // Skills matrix
  const skillsMatrix = document.getElementById('skills-matrix');
  if (skillsMatrix && Array.isArray(data.skills)) {
    skillsMatrix.innerHTML = data.skills
      .map(
        (group, index) => `
          <div class="skill-group" data-reveal style="--delay:${index * 80}ms">
            <h3>${group.group}</h3>
            <ul>${group.items.map((item) => `<li>${item}</li>`).join('')}</ul>
          </div>
        `
      )
      .join('');
    skillsMatrix.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  // Projects page grid and filters
  const projectGrid = document.getElementById('project-grid');
  const filterButtons = document.querySelectorAll('.filter-bar__btn');
  if (projectGrid && Array.isArray(data.projects)) {
    const renderProjects = (category) => {
      const filtered =
        category === 'all'
          ? data.projects
          : data.projects.filter((project) => project.category === category);
      projectGrid.innerHTML = filtered
        .map(
          (project, index) => `
            <article class="project-card project-card--detailed" data-reveal style="--delay:${index * 60}ms">
              <header>
                <div class="project-card__meta">
                  <span class="project-card__year">${project.year}</span>
                  <div class="project-card__tags">${createTagList(project.tags)}</div>
                </div>
                <h2>${project.title}</h2>
              </header>
              <p>${project.description}</p>
              <p class="project-card__outcome">${project.outcome}</p>
              <ul class="project-card__roles">${project.roles.map((role) => `<li>${role}</li>`).join('')}</ul>
              <div class="project-card__links">${createLinkBadges(project.links)}</div>
            </article>
          `
        )
        .join('');
      projectGrid.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
      applyTilt('#project-grid .project-card', 14);
    };
    renderProjects('all');

    filterButtons.forEach((btn) =>
      btn.addEventListener('click', () => {
        const category = btn.dataset.filter;
        filterButtons.forEach((button) => button.classList.remove('is-active'));
        btn.classList.add('is-active');
        renderProjects(category);
      })
    );
  }

  // Research content
  const paperList = document.getElementById('paper-list');
  if (paperList && Array.isArray(data.papers)) {
    paperList.innerHTML = data.papers
      .map(
        (paper, index) => `
          <article class="paper" data-reveal style="--delay:${index * 70}ms">
            <h3>${paper.title}</h3>
            <p class="paper__venue">${paper.venue}</p>
            <p>${paper.description}</p>
            <a class="badge" href="${paper.link}" target="_blank" rel="noreferrer">Read paper</a>
          </article>
        `
      )
      .join('');
    paperList.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  const talksGrid = document.getElementById('talks-grid');
  if (talksGrid && Array.isArray(data.talks)) {
    talksGrid.innerHTML = data.talks
      .map(
        (talk, index) => `
          <article class="talk" data-reveal style="--delay:${index * 70}ms">
            <span class="talk__type">${talk.type}</span>
            <h3>${talk.title}</h3>
            <p>${talk.event}</p>
            <a class="badge" href="${talk.link}" target="_blank" rel="noreferrer">View details</a>
          </article>
        `
      )
      .join('');
    talksGrid.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  const noteStream = document.getElementById('note-stream');
  if (noteStream && Array.isArray(data.notes)) {
    noteStream.innerHTML = data.notes
      .map(
        (note, index) => `
          <article class="note" data-reveal style="--delay:${index * 70}ms">
            <span class="note__date">${note.date}</span>
            <h3>${note.title}</h3>
            <p>${note.summary}</p>
            <a class="badge" href="${note.link}" target="_blank" rel="noreferrer">Read note</a>
          </article>
        `
      )
      .join('');
    noteStream.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  // Contact socials
  const socialIcons = document.getElementById('social-icons');
  if (socialIcons && Array.isArray(data.social)) {
    socialIcons.innerHTML = data.social
      .map(
        (social, index) => `
          <a class="icon-btn" data-reveal style="--delay:${index * 70}ms" href="${social.url}" target="_blank" rel="noreferrer">
            <span class="icon-btn__icon" data-icon="${social.icon}"></span>
            <span>${social.label}</span>
          </a>
        `
      )
      .join('');
    socialIcons.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  // Sandbox content
  const sandboxGrid = document.getElementById('sandbox-grid');
  if (sandboxGrid && Array.isArray(data.sandbox)) {
    sandboxGrid.innerHTML = data.sandbox
      .map(
        (experiment, index) => `
          <article class="sandbox-card" data-reveal style="--delay:${index * 60}ms">
            <header>
              <span class="sandbox-card__status">${experiment.status}</span>
              <h3>${experiment.title}</h3>
            </header>
            <p>${experiment.description}</p>
            <div class="sandbox-card__tech">${createTagList(experiment.tech)}</div>
            <a class="btn btn--ghost" href="${experiment.link}" target="_blank" rel="noreferrer">Launch demo</a>
          </article>
        `
      )
      .join('');
    sandboxGrid.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
    applyTilt('#sandbox-grid .sandbox-card', 10);
  }

  const roadmap = document.getElementById('roadmap');
  if (roadmap && Array.isArray(data.roadmap)) {
    roadmap.innerHTML = data.roadmap
      .map(
        (item, index) => `
          <article class="roadmap-item" data-reveal style="--delay:${index * 60}ms">
            <span class="roadmap-item__quarter">${item.quarter}</span>
            <h3>${item.title}</h3>
            <p>${item.description}</p>
          </article>
        `
      )
      .join('');
    roadmap.querySelectorAll('[data-reveal]').forEach((el) => revealObserver.observe(el));
  }

  // Form validation simulation
  const contactForm = document.getElementById('contact-form');
  if (contactForm) {
    contactForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const formStatus = contactForm.querySelector('.form-status');
      const fields = ['name', 'email', 'message'];
      let hasError = false;
      fields.forEach((fieldName) => {
        const field = contactForm.querySelector(`[name="${fieldName}"]`);
        const errorEl = contactForm.querySelector(`[data-error-for="${fieldName}"]`);
        if (!field || !errorEl) return;
        if (!field.value.trim()) {
          errorEl.textContent = 'Required';
          field.classList.add('has-error');
          errorEl.classList.remove('is-success');
          hasError = true;
        } else {
          errorEl.textContent = '';
          field.classList.remove('has-error');
         errorEl.classList.remove('is-success');
        }
      });

      const emailInput = contactForm.querySelector('[name="email"]');
      if (emailInput) {
        const errorEl = contactForm.querySelector('[data-error-for="email"]');
        const email = emailInput.value.trim();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          errorEl.textContent = 'Enter a valid email address';
          emailInput.classList.add('has-error');
          errorEl.classList.remove('is-success');
          hasError = true;
        }
      }

      if (formStatus) {
        if (hasError) {
          formStatus.textContent = 'Check the highlighted fields.';
          formStatus.classList.remove('is-success');
          formStatus.classList.add('is-error');
        } else {
          formStatus.textContent = 'Message drafted! Connect mailto link to send.';
          formStatus.classList.remove('is-error');
          formStatus.classList.add('is-success');
          contactForm.reset();
        }
      }
    });
  }

  const subscribeForm = document.getElementById('subscribe-form');
  if (subscribeForm) {
    subscribeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const emailInput = subscribeForm.querySelector('input[type="email"]');
      const errorEl = subscribeForm.querySelector('[data-error-for="subscribe-email"]');
      if (emailInput && errorEl) {
        if (!emailInput.value.trim()) {
          errorEl.textContent = 'Email required';
          emailInput.classList.add('has-error');
          errorEl.classList.remove('is-success');
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.value.trim())) {
          errorEl.textContent = 'Enter a valid email';
          emailInput.classList.add('has-error');
          errorEl.classList.remove('is-success');
        } else {
          errorEl.textContent = 'Subscribed! Expect the next transmission soon.';
          errorEl.classList.add('is-success');
          emailInput.classList.remove('has-error');
          emailInput.value = '';
        }
      }
    });
  }

  const resumeLink = document.querySelector('[data-download="resume"]');
  if (resumeLink) {
    resumeLink.addEventListener('click', (event) => {
      event.preventDefault();
      resumeLink.textContent = 'Resume coming soon';
      resumeLink.classList.add('btn--secondary');
    });
  }

  document.querySelectorAll('[data-link="calendly"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      link.textContent = 'Calendly link pending';
    });
  });

  // Animated background
  const canvas = document.getElementById('nebula-canvas');
  if (canvas) {
    const context = canvas.getContext('2d');
    let width = window.innerWidth;
    let height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;

    const nodes = Array.from({ length: Math.min(140, Math.floor(width / 14)) }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      radius: 1 + Math.random() * 1.8
    }));

    const render = () => {
      if (!context) return;
      context.fillStyle = 'rgba(6, 8, 22, 0.4)';
      context.fillRect(0, 0, width, height);

      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, 'rgba(29, 78, 216, 0.1)');
      gradient.addColorStop(0.5, 'rgba(236, 72, 153, 0.08)');
      gradient.addColorStop(1, 'rgba(16, 185, 129, 0.1)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);

      nodes.forEach((node) => {
        node.x += node.vx;
        node.y += node.vy;
        if (node.x < 0 || node.x > width) node.vx *= -1;
        if (node.y < 0 || node.y > height) node.vy *= -1;

        context.beginPath();
        context.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        context.fillStyle = 'rgba(125, 211, 252, 0.6)';
        context.fill();
      });

      const maxDistance = Math.min(180, width * 0.2);
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const nodeA = nodes[i];
          const nodeB = nodes[j];
          const dx = nodeA.x - nodeB.x;
          const dy = nodeA.y - nodeB.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < maxDistance) {
            context.beginPath();
            context.moveTo(nodeA.x, nodeA.y);
            context.lineTo(nodeB.x, nodeB.y);
            context.strokeStyle = `rgba(59, 130, 246, ${0.15 - dist / (maxDistance * 1.5)})`;
            context.lineWidth = 0.6;
            context.stroke();
          }
        }
      }
      requestAnimationFrame(render);
    };

    const handleResize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
    };

    window.addEventListener('resize', handleResize);
    render();
  }

  // Reduced motion handling
  const updateMotionPreference = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('reduce-motion');
    } else {
      document.documentElement.classList.remove('reduce-motion');
    }
  };
  updateMotionPreference();
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', updateMotionPreference);
})();
