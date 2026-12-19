export const requireElement = <Kind extends HTMLElement>(id: string): Kind => {
	const element = document.getElementById(id);
	if (!element) throw new Error(`missing element #${id}`);
	return element as Kind;
};

export const showFailure = (message: string): void => {
	const failure = document.createElement("div");
	failure.id = "failure";
	failure.textContent = message;
	document.body.append(failure);
};
